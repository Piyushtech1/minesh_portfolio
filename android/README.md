# Minesh Portfolio for Android

The signed installer is `Minesh-Portfolio.apk` in the project root. Copy it to an Android 8.0 or newer phone, open it and choose **Install**. Keep Android System WebView updated. The app needs an internet connection.

## Edit the live portfolio

1. Open **☰ → Admin** and sign in with the same credentials as the [website dashboard](https://minesh-portfolio.vercel.app/#/admin). Use **☰ → Review portfolio** to open the public site. The page links are in the hamburger menu.
2. Edit the profile, pages, projects, images, videos or services. For uploads, select a supported file through Android’s file picker.
3. Tap **Save changes** and wait for confirmation. The live website uses the same saved data. Open **Review portfolio** to see the latest published portfolio. Return to **Admin** to continue editing.
4. Use **Sign out** when finished. Reloading the dashboard or closing and reopening the app requires a fresh sign-in.

The app loads the existing React interface over HTTPS. The server continues to handle authentication, MongoDB writes and signed R2 uploads. Dashboard updates deployed on the same website reach the app without an APK rebuild. No server secrets or login credentials are embedded.

## Inbox notifications

Install version 1.4 and deploy the matching website changes. Choose **☰ → Inbox notifications → Enable inbox checks**, allow Android notifications, then enter the admin credentials. Use **Send test notification** to verify the Android notification panel and **Check inbox now** to check the connection. Android notification settings are available in the same menu.

The app checks every 30 seconds while visible. Android schedules background checks at roughly 15-minute intervals or longer, so delivery can be delayed by battery restrictions, connectivity or device sleep. Force-stopping the app prevents background checks until it is opened again. Tap a notification to open the admin inbox and sign in if needed. The device stores a scoped notification token encrypted with Android Keystore. Re-enable notifications after the token expires (90 days) or the admin credentials change. The server never sends message contents in the notification.

## Release builds on Windows

PowerShell 7, JDK 17, Android SDK Platform 36 and Build Tools 36.0.0 are required. The script uses the local tools under `.local/android` on the original build computer. On another machine set `JAVA_HOME` and `ANDROID_HOME` to the respective installations or pass `-JavaHome` and `-Sdk` to the script.

Keep an encrypted backup of the private `.local/android-signing` directory, including the keystore and password file. Keep both out of Git, hosting deployments and file shares. Future updates require the same signing key. The original release certificate has SHA-256 fingerprint `2ce443d8fd1941c8177db2e68daeb8b1581c14d4efd126146eeb25f9816be210`.

For an update, restore the private signing directory if necessary, then increment `android:versionCode` and set `android:versionName` in `app/src/main/AndroidManifest.xml`. From the repository root run

```powershell
./android/build.ps1
```

The script compiles the resources and Java code, creates a DEX file, aligns and signs the APK, and verifies it before replacing the installer. Only use `-InitializeSigningKey` for an entirely new signing identity. A new identity cannot update the existing app in place.

## Device checks

Check sign-in and cancellation of the file picker on a phone. Use a test portfolio for uploads and save tests when the changes should stay private. Check that keyboard input, rotation and switching tabs preserve edits. Check video playback and the system Back button. Disable networking before launch to exercise the retry screen, then reconnect.
