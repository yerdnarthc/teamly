# Android Notification Capture — `Teamly (Dev)` & ADB QA Runbook

End-to-end verification guide for **Student Direct Mode** (`ADR-0012`) on `Teamly (Dev)` (`com.yerdnarthc.teamly.dev`) without waiting for a live professor post in Microsoft Teams.

## Prerequisites

1. **Django backend running locally** (from repo root):
   ```powershell
   .\.venv\Scripts\Activate.ps1
   cd teamly
   python manage.py runserver 0.0.0.0:8000
   ```
2. **Android dev-client build installed** (`Teamly (Dev)` — package `com.yerdnarthc.teamly.dev`, scheme `teamly-dev`; custom native modules do not run in Expo Go).
   - Emulator: `EXPO_PUBLIC_API_URL=http://10.0.2.2:8000/api/v1`
   - Physical device over USB/Wi-Fi: set `EXPO_PUBLIC_API_URL=http://<LAN_IP>:8000/api/v1`
3. **ADB connected** (`adb devices` shows `device`), and you are signed into `Teamly (Dev)`.

---

## 1. Grant Android Notification Access

Either tap **Open Notification Access Settings** inside **Profile → Notification Capture** and enable **Teamly (Dev)**, or grant via ADB:

```powershell
adb shell cmd notification allow_listener com.yerdnarthc.teamly.dev/expo.modules.teamsnotificationcapture.TeamsNotificationListenerService
```

Verify the listener is registered and enabled:

```powershell
adb shell settings get secure enabled_notification_listeners
```

Return to **Teamly (Dev) → Profile → Notification Capture** and confirm:
- Status pill shows **ACCESS NEEDED** → **ACTIVE** once **Capture Teams Assignments** is toggled on.

---

## 2. Simulate a New Teams Assignment Notification

In **Profile → Notification Capture → Dev Simulation Harness (`TEAMLY (DEV)`)**:

1. Tap **Simulate New Assignment**.
   - Sends `CS 301 - Data Structures` / `"New assignment: Lab 4: Binary Trees. Due Nov 20 at 11:59 PM"` (`channel_id: "edu_assignments"`, `package_name: "com.microsoft.teams"`) through `enqueueAndFlushNotification` → `POST /api/v1/sync/notifications/ingest/`.
2. Confirm the inline banner reports `created` (`NOTIFICATION_CAPTURED`).
3. Open **Assignments** tab: verify **Lab 4: Binary Trees** appears under **CS 301 - Data Structures** with due date **Nov 20, 11:59 PM**.
4. Open **Profile → View Sync Diagnostics & Event Stream**:
   - Confirm **Student Direct Mode** shows **ACTIVE**.
   - Confirm the Event Stream shows **Captured** (`NOTIFICATION_CAPTURED`) for **Lab 4: Binary Trees**.

---

## 3. Verify Idempotent Re-Delivery (Zero Duplicates)

1. Tap **Simulate New Assignment** a second time.
2. Confirm the inline banner reports **Idempotent replay verified: existing assignment deduplicated with 0 duplicates.**
3. Confirm **Assignments** still has exactly one **Lab 4: Binary Trees** record and **Sync Diagnostics** did not emit a duplicate `NOTIFICATION_CAPTURED` event.

---

## 4. Simulate a Deadline-Shift Update (`DeadlineHistory(source="NOTIF")`)

1. Before shifting, optionally edit **Lab 4: Binary Trees** in the app (add a **Subtask**, **Personal Note**, or change status to **In Progress**) to verify **Teamly-Managed Data** preservation.
2. In **Profile → Notification Capture → Dev Simulation Harness**, tap **Simulate Deadline Shift**.
   - Sends `"Lab 4: Binary Trees due date changed to Nov 25 at 5:00 PM"`.
3. Confirm the inline banner reports **Simulated deadline shift updated due date (Nov 25) and recorded `DeadlineHistory(source='NOTIF')`**.
4. Verify:
   - **Lab 4: Binary Trees** due date is now **Nov 25, 5:00 PM** while your **Subtask**, **Personal Note**, and status remain untouched.
   - **Sync Diagnostics** shows a **Due Changed** (`DEADLINE_CHANGED`) event.
   - Optional Django shell check:
     ```powershell
     cd teamly
     ..\.venv\Scripts\python.exe manage.py shell -c "from apps.ai_assistant.models import DeadlineHistory; print(list(DeadlineHistory.objects.filter(source='NOTIF').values('assignment__title','old_due','new_due','source')))"
     ```

---

## 5. Confirm Non-Assignment / Private Chat Notifications Are Ignored

1. Tap **Simulate Chat (Ignored)**.
   - Sends a `chat_1on1` private message (`"Juan Dela Cruz"` / `"Hey did you finish the assignment?"`).
2. Confirm the inline banner reports **Non-assignment / private chat notification rejected (400) and dropped without creating records.**
3. Confirm no **Subject**, **Assignment**, or **AssignmentEvent** was created.
4. *(Native layer note)*: On a real Android notification, `TeamsNotificationFilter.kt` discards `chat_1on1` and all non-`com.microsoft.teams` packages on-device before reaching JavaScript or the network.

---

## 6. Verify Non-Dev Build Guard (`preview` / `production`)

The Dev Simulation Harness is strictly gated by `isDevNotificationSimulationAllowed()` (`__DEV__ === true` **and** `teamly-dev` / `com.yerdnarthc.teamly.dev` development variant). In `APP_VARIANT=preview` (`Teamly (Preview)`) and `APP_VARIANT=production` (`Teamly`):
- The Dev Simulation Harness UI is never rendered.
- `simulateTeamsNotificationCapture()` throws immediately without making any network call.

Automated verification:

```powershell
cd teamly-mobile
npm test -- --watchAll=false __tests__/notificationCaptureDevHarness.test.tsx
```

---

## 7. Cleanup & Logout Queue Wipe

- Logging out via **Profile → Log Out** clears any buffered native/offline capture queue (`clearPendingNotificationQueue()`).
- To revoke Android Notification Access after QA:
  ```powershell
  adb shell cmd notification disallow_listener com.yerdnarthc.teamly.dev/expo.modules.teamsnotificationcapture.TeamsNotificationListenerService
  ```
