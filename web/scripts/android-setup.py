#!/usr/bin/env python3
"""Run after `cap add android`: camera permission, minimum Android 8, and a version that only goes up."""
import pathlib, re, sys
root = pathlib.Path('android')
def edit(path, old, new):
    p = root / path
    s, n = re.subn(old, new, p.read_text(), count=1)
    assert n == 1, (path, old)
    p.write_text(s)
edit('app/src/main/AndroidManifest.xml', r'<application', '<uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <application')
edit('variables.gradle', r'minSdkVersion = \d+', 'minSdkVersion = 26')
# Google sign-in comes back to the app through this address
edit('app/src/main/AndroidManifest.xml', r'</activity>', '    <intent-filter>\\n                <action android:name="android.intent.action.VIEW" />\\n                <category android:name="android.intent.category.DEFAULT" />\\n                <category android:name="android.intent.category.BROWSABLE" />\\n                <data android:scheme="com.cutlog.preview" android:host="auth" />\\n            </intent-filter>\\n        </activity>')
code = int(sys.argv[1])
edit('app/build.gradle', r'versionCode \d+', f'versionCode {code}')
edit('app/build.gradle', r'versionName "[^"]*"', f'versionName "2.0.{code}"')
