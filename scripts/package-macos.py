"""Build the macOS Universal preview from reviewed application assets, no user profiles."""
from __future__ import annotations

import argparse
import base64
import hashlib
import html
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import zlib

ROOT = Path(__file__).resolve().parents[1]
MAC = ROOT / "macos"
NATIVE = MAC / "native"
ZIP = "Plum-Office-mac-universal.zip"
TARGET = "14.0"
ARCHES = {"x86_64": ("x86_64", "amd64"), "arm64": ("aarch64", "arm64")}
VERSION = json.loads((ROOT/"package.json").read_text("utf-8"))["version"]
BUNDLE = "org.plumoffice.desktop"
NAME = "Plum Office.app"
START = "Start Here.txt"
WEB = "Plum Office Web.html"


def run(*args, cwd=ROOT, env=None):
    subprocess.run([str(x) for x in args], check=True, cwd=cwd, env=env)


def program(value):
    found = shutil.which(value)
    if not found:
        raise SystemExit("Could not find " + value)
    return str(Path(found).resolve())


def build_tools():
    go = program(os.environ.get("PLUM_GO", "go"))
    cross = platform.system() != "Darwin"
    if cross:
        zig = program(os.environ.get("PLUM_ZIG", "zig"))
        rc = program(os.environ.get("PLUM_RCODESIGN", "rcodesign"))
        return go, zig, rc
    return go, None, None


def shell_stubs(work):
    # Minimal link-time references to public system classes for cross compilation.
    # The native build uses xcrun, real platform headers and Apple codesign.
    framework = "/System/Library/Frameworks"
    def fw(name, version="C"):
        return f"{framework}/{name}.framework/Versions/{version}/{name}"
    exports = {
        fw("Foundation"): ("objc-classes", "NSObject NSArray NSBundle NSCharacterSet NSDictionary "
                            "NSJSONSerialization NSMutableData NSMutableSet NSNumber NSPipe NSString NSTask NSURL"),
        fw("AppKit"): ("objc-classes", "NSApplication NSMenu NSMenuItem NSOpenPanel NSSavePanel "
                       "NSAlert NSWindow NSWorkspace"),
        fw("UniformTypeIdentifiers","A"): ("objc-classes", "UTType"),
        fw("WebKit","A"): ("objc-classes", "WKContentWorld WKUserScript WKWebView WKWebViewConfiguration WKWebsiteDataStore"),
        fw("CoreFoundation","A"): ("symbols", "___CFConstantStringClassReference"),
        "/usr/lib/libobjc.A.dylib": ("symbols", "_objc_autoreleasePoolPop _objc_autoreleasePoolPush "
            "_objc_msgSend _objc_storeStrong __objc_empty_cache _objc_alloc _objc_autoreleaseReturnValue "
            "_objc_release _objc_retain _objc_retainAutoreleasedReturnValue _objc_unsafeClaimAutoreleasedReturnValue "
            "_objc_retainBlock _objc_alloc_init _objc_autorelease _objc_claimAutoreleasedReturnValue _objc_msgSendSuper2"),
    }
    for install, (section,names) in exports.items():
        file=work/(install.split('/')[-1]+".tbd")
        file.write_text("--- !tapi-tbd\ntbd-version: 4\ntargets: [ x86_64-macos, arm64-macos ]\n"
                        f"install-name: '{install}'\nexports:\n  - targets: [ x86_64-macos, arm64-macos ]\n"
                        f"    {section}: [ {', '.join(names.split())} ]\n...\n", "ascii", newline="\n")
        yield str(file)


def universal(thins, out):
    if platform.system()=="Darwin":
        run("xcrun", "lipo", "-create", *thins, "-output", out)
    else:
        # FAT_MAGIC and fat_arch are big endian. Keep the 16 KiB alignment
        # needed by the larger page size of the two macOS architectures.
        blob=bytearray(struct.pack(">II",0xcafebabe,len(thins))+b"\0"*(20*len(thins)))
        for i,file in enumerate(thins):
            data=file.read_bytes()
            magic,cpu,sub=struct.unpack_from("<III",data)
            if magic!=0xfeedfacf or cpu not in (0x1000007,0x100000c):
                raise ValueError("Invalid Mach-O input")
            blob+=b"\0"*(-len(blob)%16384)
            struct.pack_into(">IIIII",blob,8+20*i,cpu,sub,len(blob),len(data),14)
            blob+=data
        out.write_bytes(blob)
    out.chmod(0o755)


def build(work, contents, go, zig, signer):
    stubs=list(shell_stubs(work)) if zig else []
    mains, helpers = [], []
    for arch, (cpu,goarch) in ARCHES.items():
        core=work/("helper-"+arch)
        env=dict(os.environ, GOOS="darwin", GOARCH=goarch, CGO_ENABLED="0",
                 GOFLAGS="", GOENV="off", GOWORK="off", GOTOOLCHAIN="local", GOPROXY="off")
        run(go,"build","-trimpath","-buildvcs=false","-ldflags=-s -w","-o",core,".",cwd=MAC,env=env)
        helpers.append(core)
        target=work/("shell-"+arch)
        flags=["-target",f"{arch}-apple-macos{TARGET}","-Wall","-Wextra","-Os","-fobjc-arc","-fblocks"]
        if zig:
            obj=work/(arch+".o")
            run(zig,"clang",*flags,"-DPLUM_CROSS","-c","App.m","-o",obj,cwd=NATIVE)
            run(zig,"cc","-target",f"{cpu}-macos.{TARGET}","-Wl,-headerpad,4000","-s","-o",target,obj,*stubs,cwd=work)
        else:
            run("xcrun","clang",*flags,"-framework","Cocoa","-framework","AppKit","-framework","WebKit",
                "-framework","UniformTypeIdentifiers","App.m","-o",target,cwd=NATIVE)
        mains.append(target)
    main=contents/"MacOS/PlumOffice"
    helper=contents/"Helpers/PlumBridge"
    universal(mains,main)
    universal(helpers,helper)
    app=contents.parent
    if signer:
        run(signer,"-C","/dev/null","sign","--timestamp-url","none",app)
    else:
        for path in [helper,app]:
            run("/usr/bin/codesign","--force","--sign","-","--timestamp=none",path)
        run("/usr/bin/codesign","--verify","--deep","--strict","--all-architectures",app)
        for path in [helper,main]:
            run("xcrun","lipo",path,"-verify_arch","arm64","x86_64")


def chunk(name, data):
    return struct.pack(">I",len(data))+name+data+struct.pack(">I",zlib.crc32(name+data))


def icon():
    # Rasterize the original stacked Plum mark at each macOS scale.
    body = bytearray()
    for n, keys in [(16,[b"icp4"]),(32,[b"icp5",b"ic11"]),(64,[b"icp6",b"ic12"]),
                    (128,[b"ic07"]),(256,[b"ic08",b"ic13"]),(512,[b"ic09",b"ic14"]),(1024,[b"ic10"])]:
        raw = bytearray()
        xs=[abs((x+.5)/n-.5)*304 for x in range(n)]
        for y in range(n):
            v=(y+.5)/n*304-24
            raw.append(0)
            for u in xs:
                c=b"\x19\x1d\x27\xff"
                if max(0,u-72)**2+max(0,abs(v-128)-72)**2>56**2:
                    c=b"\0\0\0\0"
                elif u<=90:
                    if abs(v-87) <= 47-u*47/90:
                        c=b"\x8c\xb1\xff\xff"
                    for dy,color in [(0,b"\x65\x91\xed\xff"),(41,b"\x44\x6a\xbd\xff")]:
                        top=146-u*32/62 if u<62 else 114+(u-62)/2
                        if top<=v-dy<=175-u*47/90:
                            c=color
                raw+=c
        png=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",n,n,8,6,0,0,0))
        png+=chunk(b"IDAT",zlib.compress(raw,9))+chunk(b"IEND",b"")
        for k in keys:
            body+=k+struct.pack(">I",len(png)+8)+png
    return b"icns"+struct.pack(">I",len(body)+8)+body


def web_assets():
    page=(ROOT/"index.html").read_text("utf-8")
    paths=re.findall(r'<(?:link|script)\b[^>]*?\b(?:href|src)="([^"]+)"',page)
    if not {"brand.ico","office.js","office.css","connections.js","connections.css"}<=set(paths):
        raise ValueError("Missing required app references")
    if any(not re.fullmatch(r"brand\.ico|[a-z][a-z0-9-]*\.(js|css)",name) for name in paths):
        raise ValueError("Unexpected web asset")
    assets={}
    for name in paths+["index.html","fonts/pretendard.woff2"]:
        source=ROOT/name
        if source.is_symlink() or source.resolve()!=source or not source.is_file():
            raise ValueError("Expected plain file: "+name)
        assets[name]=source.read_bytes()
    return assets


def standalone(assets):
    def uri(name,kind):
        return "data:"+kind+";base64,"+base64.b64encode(assets[name]).decode("ascii")
    page=assets["index.html"].decode().replace("\r\n","\n")
    scripts=[]
    hashes=[]
    def script(match):
        code=assets[match[1]].decode().replace("\r\n","\n").replace("\r","\n")
        if "</script" in code.lower():
            raise ValueError("Unsafe inline script delimiter")
        digest=base64.b64encode(hashlib.sha256(code.encode()).digest()).decode()
        hashes.append("'sha256-"+digest+"'")
        scripts.append("<script>"+code+"</script>")
        return ""
    def style(match):
        css=assets[match[1]].decode().replace("url(fonts/pretendard.woff2)",
                                              'url("'+uri("fonts/pretendard.woff2","font/woff2")+'")')
        if "</style" in css.lower():
            raise ValueError("Unsafe inline style delimiter")
        return "<style>"+css+"</style>"
    page=re.sub(r'<script defer src="([^"]+)"></script>',script,page)
    page=re.sub(r'<link rel="stylesheet" href="([^"]+)"\s*/>',style,page)
    page=page.replace('href="brand.ico"', 'href="'+uri("brand.ico","image/x-icon")+'"')
    policy=("default-src 'none'; script-src "+" ".join(hashes)+"; style-src 'unsafe-inline'; "
            "img-src data:; font-src data:; connect-src https://api.github.com https://raw.githubusercontent.com; frame-src about:; "
            "base-uri 'none'; object-src 'none'; form-action 'none'")
    page,n=re.subn(r'(<meta\s+http-equiv="Content-Security-Policy"\s+content=")[^"]+"',r'\g<1>'+policy+'"',page)
    if n!=1 or len(scripts)!=sum(path.endswith(".js") for path in assets):
        raise ValueError("Refuse an unprotected or incomplete standalone file")
    notices="\n\n".join(name+"\n\n"+(ROOT/name).read_text("utf-8")
        for name in ("LICENSE","THIRD_PARTY_NOTICES.md","fonts/pretendard-license.txt"))
    head,body,tail=page.rpartition("</body>")
    if not body:
        raise ValueError("Missing page body")
    slot='<template id="plum-licenses">\n'+html.escape(notices, quote=False)+'\n</template>\n'
    return (head+"\n".join(scripts)+"\n"+slot+body+tail).encode("utf-8")


def resources(contents,go):
    version,tag,build=VERSION.partition("-rc.")
    if not tag or not build.isdigit():
        raise ValueError("Only a numbered preview can use ad hoc signing")
    info=dict(CFBundleName="Plum Office",CFBundleDisplayName="Plum Office",CFBundleExecutable="PlumOffice",
              CFBundleIconFile="PlumOffice.icns",CFBundleIdentifier=BUNDLE,CFBundlePackageType="APPL",
              CFBundleShortVersionString=version,CFBundleVersion=build,CFBundleInfoDictionaryVersion="6.0",
              CFBundleDevelopmentRegion="en",CFBundleLocalizations=["en","ko"],LSMinimumSystemVersion=TARGET,
              LSApplicationCategoryType="public.app-category.productivity",NSHighResolutionCapable=True,
              NSPrincipalClass="NSApplication",NSHumanReadableCopyright="Plum Office contributors · MIT")
    resources=contents/"Resources"
    for d in ["MacOS","Helpers","Resources/Web/fonts","Resources/Notices"]:
        (contents/d).mkdir(parents=True)
    (contents/"Info.plist").write_bytes(plistlib.dumps(info))
    (resources/"PlumOffice.icns").write_bytes(icon())
    assets=web_assets()
    for name,data in assets.items():
        (resources/"Web"/name).write_bytes(data)
    notices=resources/"Notices"
    for name in ["LICENSE","THIRD_PARTY_NOTICES.md","fonts/pretendard-license.txt"]:
        shutil.copyfile(ROOT/name,notices/Path(name).name)
    go_root=Path(subprocess.check_output([go,"env","GOROOT"],text=True,encoding="utf-8",
                 env=dict(os.environ, GOTOOLCHAIN="local",GOENV="off",GOWORK="off")).strip())
    shutil.copyfile(go_root/"LICENSE",notices/"Go-LICENSE.txt")
    return standalone(assets)


def pack(target,app,fallback):
    with ZipFile(target,"w",compression=ZIP_DEFLATED,compresslevel=9) as archive:
        def put(name,data,executable=False):
            info=ZipInfo(name)
            info.create_system=3
            info.compress_type=ZIP_DEFLATED
            info.external_attr=(stat.S_IFREG | (0o755 if executable else 0o644))<<16
            archive.writestr(info,data)
        put(START,(MAC/"Start-Here.txt").read_bytes())
        put(WEB,fallback)
        for entry in sorted(app.rglob("*")):
            if entry.is_symlink():
                raise ValueError("Unexpected link in new app")
            if entry.is_file():
                name=entry.relative_to(app.parent).as_posix()
                put(name,entry.read_bytes(),name in (NAME+"/Contents/MacOS/PlumOffice",NAME+"/Contents/Helpers/PlumBridge"))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,default=ROOT/"dist")
    parser.add_argument("--smoke",action="store_true",help="Run offscreen WebKit startup test on a Mac")
    args=parser.parse_args()
    if args.smoke and platform.system()!="Darwin":
        parser.error("--smoke needs macOS")
    out=args.out.resolve()
    out.mkdir(exist_ok=True,parents=True)
    go,zig,signer=build_tools()
    with tempfile.TemporaryDirectory(prefix="plum-mac-",dir=out) as temp:
        work=Path(temp)
        app=work/NAME
        contents=app/"Contents"
        fallback=resources(contents,go)
        build(work,contents,go,zig,signer)
        artifact=work/ZIP
        pack(artifact,app,fallback)
        run(sys.executable,"-I","-X","utf8",ROOT/"scripts/test-macos.py",artifact)
        if args.smoke:
            subprocess.run([str(contents/"MacOS/PlumOffice"),"--plum-self-test"],timeout=40,check=True)
        digest=hashlib.sha256(artifact.read_bytes()).hexdigest()
        checksum=work/(ZIP+".sha256")
        checksum.write_text(f"{digest}  {ZIP}\n",encoding="ascii",newline="\n")
        os.replace(artifact,out/ZIP)
        os.replace(checksum,out/checksum.name)
        print(f"Plum Office {VERSION} macOS {TARGET}+ Universal preview · {digest}")


if __name__=="__main__":
    main()
