# WorkbookLM embedded JRE and Windows packaging

The [v0.8.5 pre-release](release/v0.8.5-release-notes.md) introduces the WorkbookLM name and new icon. Packaging produces `WorkbookLM-0.8.5-win-x64-portable.zip` and its matching `.zip.sha256`. Keep `Drill Notebook.exe` inside the archive for existing shortcuts, the program manifest and the Windows update helper.

The v0.8.4 updater requires the original repository and ZIP name. For the one-time v0.8.5 transition, publish the revised WorkbookLM ZIP in the [main repository](https://github.com/qilin-software/WorkbookLM/releases/tag/v0.8.5). Verify its SHA-256 and copy the same bytes to the [legacy repository](https://github.com/qilin-software/drill-notebook) as `Drill-Notebook-0.8.5-win-x64-portable.zip`. Regenerate the checksum file with the matching filename. The original v0.8.5 ZIP on the main release page still checks the legacy feed. Anyone who installed that first build needs a [manual update](release/v0.8.5-release-notes.md#手动更新) because the version number is unchanged. Both revised packages use the WorkbookLM feed.

Generate the embedded runtime with the release JDK. The [Windows workflow](../.github/workflows/release-portable.yml) uses Temurin 17 and the following module list.

```powershell
jlink --add-modules java.se,jdk.crypto.ec,jdk.crypto.cryptoki,jdk.crypto.mscapi,jdk.naming.dns,jdk.unsupported,jdk.zipfs,jdk.httpserver,jdk.management,jdk.charsets,jdk.security.auth,jdk.security.jgss `
  --strip-debug --no-header-files --no-man-pages --compress=2 `
  --output jre
```

The trimmed runtime must cover every module Spring Boot 3 + embedded Tomcat touch at startup. Hand-listing only a few `java.*` modules fails in two stages: first with visible `NoClassDefFoundError`s (`java.beans.PropertyEditorSupport` needs `java.desktop`; `javax.naming.NamingException` needs `java.naming`), then — even after adding those — with a **silent `exit 1` and no stack trace**, because the JVM dies during logging-system init before Logback can print (missing `jdk.charsets` for the Windows console code page, plus `java.logging` / `java.prefs` / `java.xml.crypto` etc.). Using the `java.se` aggregate (pulls in every standard `java.*` module) plus the server/Windows `jdk.*` modules above is the verified working set (~50 MB, boots to a healthy `/api/health`). Prefer this over a fragile hand-picked list; a missing standard module is far costlier than a slightly larger JRE for a local desktop app.

Keep the resulting `jre/` directory at the repository root while packaging. The Electron bridge prefers `jre/bin/java.exe` in packaged mode and refuses to fall back to a system JRE. The electron-builder configuration copies it into the packaged resources together with the backend jar as `backend/app.jar`.

From the repository root, install the locked dependencies and run the [local quality checks](test/TESTING_GUIDELINES.md). Use PowerShell 7 and an installed Rust toolchain for the packaging step.

```powershell
npm run package:portable -- -Rebuild -Version v0.8.5
```

The local script and the workflow default to `0.8.5`. The optional `-Version` argument accepts a version with or without a leading `v` and sets both the application metadata and the ZIP filename. `-Rebuild` refreshes existing build outputs. Local packaging creates a verification artifact without publishing it. Keep the generated `jre/` out of version control.

The workflow installs locked dependencies with `npm ci`, compiles Electron and its release metadata modules, and runs release-configuration tests. The fixtures require the compiled modules on a clean checkout. The workflow then builds the frontend and Rust update helper and packages the backend with Java 17 and `-DskipTests`. Run the full frontend and backend suites locally before release. Tag pushes publish a **pre-release**. Manual runs only upload artifacts unless `publish_release` is enabled.

The animated book lives in `app.asar` alongside the Electron main process. Windows uses Koffi to composite its transparent frames. Keep the platform-specific optional npm dependency installed. The shared `afterPack` hook checks the PNG, ICO, and `resources/app.asar.unpacked/node_modules/@koromix/koffi-win32-x64/win32_x64/koffi.node` before compression. A missing or empty file fails the build.

The portable update feature uses the same directory ZIP layout. Packaging includes `resources/updater/drill-updater.exe`, generates a root `drill-program-manifest.json` with a size and SHA-256 for every managed program file, and emits a matching `.zip.sha256` beside the ZIP. Both ZIP and checksum are uploaded. The updater prefers the WorkbookLM ZIP and recognizes historical Drill-Notebook ZIPs at the new repository. Each checksum belongs to one exact ZIP filename. User data, configuration, models and attachments are outside the program manifest. Build the helper with `npm run build:updater` using an installed Rust toolchain. Cargo cache, build output and temporary files remain inside the workspace.

The updater waits for Electron and the JVM to exit before backing up and replacing program files; the embedded JRE is a managed program component. All update settings, caches, staging, helper transactions and program/database backups remain under APP_ROOT. See the [update specification](archive/v0.8.0/app-update/spec.md) for graceful shutdown, health acknowledgement and recovery.

For a real local update test, build the backend JAR and JRE first, then run `npm run test:updater:desktop`. This builds a fresh isolated portable test directory under `temp/`, uses the actual Electron entry, renderer, JAR and JRE, and checks normal update, startup automatic update and failed-JAR recovery. The 2026-11-12 local test used a JRE generated with Java 21; source compatibility remains Java 17 and the release workflow continues to generate Java 17. The isolated test does not publish or update a user's installation; details and remaining release checks are in the [validation record](archive/v0.8.0/app-update/plan.md).
