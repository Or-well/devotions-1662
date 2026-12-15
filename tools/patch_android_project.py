#!/usr/bin/env python3
"""
Post-`tauri android init` Android project patcher for 常礼 · Devotions.

1. Copies localized strings.xml (values / values-zh) and MainActivity.kt from
   src-tauri/android-overlays/ into src-tauri/gen/android/app/src/main/.
2. Patches generated AndroidManifest.xml in-place to disable Android Auto Backup
   (allowBackup="false", fullBackupContent="false") and cleartext HTTP traffic
   without overwriting Tauri's generated @style/Theme.* reference.
3. If src-tauri/gen/android/keystore.properties exists, patches
   src-tauri/gen/android/app/build.gradle.kts with the official Tauri v2 release
   signingConfigs block so `tauri android build --apk true` emits a signed APK.
"""

from __future__ import annotations

import re
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ANDROID_NS = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", ANDROID_NS)


def merge_strings_xml(overlay_xml: Path, target_xml: Path) -> None:
    """Merge <string name="..."> entries from overlay_xml into target_xml, preserving Tauri-generated keys."""
    if not target_xml.exists():
        target_xml.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(overlay_xml, target_xml)
        print(f"[patch_android] Copied {target_xml.name}")
        return

    overlay_tree = ET.parse(overlay_xml)
    target_tree = ET.parse(target_xml)
    target_root = target_tree.getroot()
    existing = {
        el.attrib["name"]: el
        for el in target_root.findall("string")
        if "name" in el.attrib
    }

    for src_el in overlay_tree.getroot().findall("string"):
        name = src_el.attrib.get("name")
        if not name:
            continue
        if name in existing:
            existing[name].text = src_el.text
        else:
            new_el = ET.SubElement(target_root, "string", {"name": name})
            new_el.text = src_el.text

    ET.indent(target_tree, space="    ")
    target_tree.write(target_xml, encoding="utf-8", xml_declaration=True)
    print(f"[patch_android] Merged {overlay_xml.parent.name}/{overlay_xml.name}")


def copy_overlays(repo_root: Path, gen_main: Path) -> None:
    overlay_main = repo_root / "src-tauri" / "android-overlays" / "app" / "src" / "main"

    # Merge default strings.xml so any Tauri-generated keys (e.g. main_activity_title) remain intact
    merge_strings_xml(
        overlay_main / "res/values/strings.xml",
        gen_main / "res/values/strings.xml",
    )

    for rel in (
        Path("res/values-zh/strings.xml"),
        Path("java/io/github/orwell/devotions1662/MainActivity.kt"),
    ):
        src = overlay_main / rel
        dst = gen_main / rel
        if not src.exists():
            raise FileNotFoundError(f"Missing overlay file: {src}")
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        print(f"[patch_android] Copied {rel}")


def patch_manifest(gen_main: Path) -> None:
    manifest_path = gen_main / "AndroidManifest.xml"
    if not manifest_path.exists():
        raise FileNotFoundError(f"Generated AndroidManifest.xml not found at {manifest_path}")

    tree = ET.parse(manifest_path)
    root = tree.getroot()
    app_el = root.find("application")
    if app_el is None:
        raise RuntimeError("No <application> element found in AndroidManifest.xml")

    app_el.set(f"{{{ANDROID_NS}}}allowBackup", "false")
    app_el.set(f"{{{ANDROID_NS}}}fullBackupContent", "false")
    app_el.set(f"{{{ANDROID_NS}}}usesCleartextTraffic", "false")
    tree.write(manifest_path, encoding="utf-8", xml_declaration=True)
    print(f"[patch_android] Patched {manifest_path} (allowBackup=false, usesCleartextTraffic=false)")


def patch_release_signing(gen_android: Path) -> None:
    ks_props = gen_android / "keystore.properties"
    gradle_path = gen_android / "app" / "build.gradle.kts"
    if not ks_props.exists():
        print("[patch_android] No keystore.properties found; skipping release signingConfigs patch")
        return
    if not gradle_path.exists():
        raise FileNotFoundError(f"Generated build.gradle.kts not found at {gradle_path}")

    text = gradle_path.read_text(encoding="utf-8")
    if 'create("release")' in text and "keystore.properties" in text:
        print("[patch_android] Release signingConfigs already configured in build.gradle.kts")
        return

    # Ensure required Java imports exist at top of build.gradle.kts
    imports = []
    if "import java.io.FileInputStream" not in text:
        imports.append("import java.io.FileInputStream")
    if "import java.util.Properties" not in text:
        imports.append("import java.util.Properties")
    if imports:
        text = "\n".join(imports) + "\n" + text

    signing_block = """    signingConfigs {
        create("release") {
            val keystorePropertiesFile = rootProject.file("keystore.properties")
            val keystoreProperties = Properties()
            if (keystorePropertiesFile.exists()) {
                keystoreProperties.load(FileInputStream(keystorePropertiesFile))
            }
            keyAlias = keystoreProperties["keyAlias"] as String
            keyPassword = keystoreProperties["keyPassword"] as String
            storeFile = rootProject.file(keystoreProperties["storeFile"] as String)
            storePassword = keystoreProperties["storePassword"] as String
        }
    }
"""

    if "buildTypes {" not in text:
        raise RuntimeError("Could not locate `buildTypes {` in build.gradle.kts")

    text = text.replace("buildTypes {", signing_block + "\n    buildTypes {", 1)

    # Wire signingConfig inside getByName("release") { ... }
    release_pat = re.compile(r'(getByName\("release"\)\s*\{)')
    if not release_pat.search(text):
        raise RuntimeError('Could not locate `getByName("release") {` in build.gradle.kts')
    text = release_pat.sub(
        r'\1\n            signingConfig = signingConfigs.getByName("release")',
        text,
        count=1,
    )

    gradle_path.write_text(text, encoding="utf-8")
    print(f"[patch_android] Patched {gradle_path} with release signingConfigs")


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    gen_android = repo_root / "src-tauri" / "gen" / "android"
    gen_main = gen_android / "app" / "src" / "main"
    if not gen_main.exists():
        print(f"[patch_android] Error: {gen_main} does not exist. Run `pnpm tauri android init` first.", file=sys.stderr)
        return 1

    copy_overlays(repo_root, gen_main)
    patch_manifest(gen_main)
    patch_release_signing(gen_android)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
