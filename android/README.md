# Minesh Portfolio for Android

The signed installer is `Minesh-Portfolio.apk` in the project root. Copy it to an Android 8.0 or newer phone, open it and choose **Install**. Keep Android System WebView updated. The app needs an internet connection.

## Edit the live portfolio

1. Open **☰ → Admin** and sign in with the same credentials as the [website dashboard](https://minesh-portfolio.vercel.app/#/admin). Use **☰ → Review portfolio** to open the public site. The page links are in the hamburger menu.
2. Edit the profile, pages, projects, images, videos or services. For uploads, select a supported file through Android’s file picker.
3. Tap **Save changes** and wait for confirmation. The live website uses the same saved data. Open **Review portfolio** to see the latest published portfolio. Return to **Admin** to continue editing.
4. Use **Sign out** when finished. Reloading the dashboard or closing and reopening the app requires a fresh sign-in.

The app loads the existing React interface over HTTPS. The server continues to handle authentication, MongoDB writes and signed R2 uploads. Dashboard updates deployed on the same website reach the app without an APK rebuild. No server secrets or login credentials are embedded.

## Inbox notifications

Install version 1.6 and deploy the matching website changes. Choose **☰ → Inbox notifications → Enable push notifications**, allow Android notifications, then enter the admin credentials. Use **Send test notification** to verify the Android notification panel.

Version 1.6 uses Firebase Cloud Messaging for Android notifications, including when the app is in the background. It no longer polls the inbox. Android may delay delivery due to connectivity, battery restrictions or force-stop. Tap a notification to open the admin inbox. The server sends a generic alert without the visitor's message.

### Firebase setup required for push

1. In Firebase Console create or select a project and add an Android app with package name `app.vercel.minesh_portfolio.manager`. Download `google-services.json`. Set the Vercel variable `FIREBASE_ANDROID_CONFIG` to its complete JSON as one value.
2. In the same Firebase project enable the Firebase Cloud Messaging API and create a service account key under Project settings → Service accounts. Set the Vercel server environment variable `FIREBASE_SERVICE_ACCOUNT` to the complete service-account JSON. Keep this private and never put it in the Android app or Git.
3. Redeploy the website, then install the signed v1.6 APK. Open **☰ → Inbox notifications → Enable push notifications**, grant permission and sign in as admin. The app obtains the public Firebase configuration from the server.
4. Submit a new contact form and check the Android notification panel with the app in the background. The phone needs Google Play services. The test notification only checks local Android permission.

If Firebase configuration is missing, the app reports that push setup is required. Existing 1.5 APKs cannot receive FCM pushes.

## Release builds on Windows

PowerShell 7, JDK 17, Gradle 8.11.1, Android SDK Platform 36 and Build Tools 36.0.0 are required. The script uses local tools under `.local/android` on the original build computer. On another machine install Gradle on PATH and set `JAVA_HOME` and `ANDROID_HOME` or pass `-JavaHome` and `-Sdk` to the script.

Keep an encrypted backup of the private `.local/android-signing` directory, including the keystore and password file. Keep both out of Git, hosting deployments and file shares. Future updates require the same signing key. The original release certificate has SHA-256 fingerprint `2ce443d8fd1941c8177db2e68daeb8b1581c14d4efd126146eeb25f9816be210`.

For an update, restore the private signing directory if necessary, then increment `versionCode` and set `versionName` in `app/build.gradle`. From the repository root run

```powershell
./android/build.ps1
```

The script builds the release with Gradle, aligns and signs the APK, and verifies it before replacing the installer. Only use `-InitializeSigningKey` for an entirely new signing identity. A new identity cannot update the existing app in place.

## Device checks

Check sign-in and cancellation of the file picker on a phone. Use a test portfolio for uploads and save tests when the changes should stay private. Check that keyboard input, rotation and switching tabs preserve edits. Check video playback and the system Back button. Disable networking before launch to exercise the retry screen, then reconnect.
