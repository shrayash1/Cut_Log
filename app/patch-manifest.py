#!/usr/bin/env python3
"""Adds camera + Health Connect (read steps) declarations to the generated Android manifest."""
import pathlib, sys
p = pathlib.Path(sys.argv[1])
s = p.read_text()
perms = '''    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.health.READ_STEPS" />
    <queries>
        <package android:name="com.google.android.apps.healthdata" />
    </queries>
'''
act = '''        <activity android:name="com.fit_up.health.capacitor.PermissionsRationaleActivity" android:exported="true">
            <intent-filter>
                <action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" />
            </intent-filter>
        </activity>
        <activity-alias android:name="ViewPermissionUsageActivity" android:exported="true"
            android:targetActivity="com.fit_up.health.capacitor.PermissionsRationaleActivity"
            android:permission="android.permission.START_VIEW_PERMISSION_USAGE">
            <intent-filter>
                <action android:name="android.intent.action.VIEW_PERMISSION_USAGE" />
                <category android:name="android.intent.category.HEALTH_PERMISSIONS" />
            </intent-filter>
        </activity-alias>
'''
assert "<application" in s and "</application>" in s
s = s.replace("<application", perms + "    <application", 1)
s = s.replace("</application>", act + "    </application>", 1)
p.write_text(s)
print("manifest patched")
