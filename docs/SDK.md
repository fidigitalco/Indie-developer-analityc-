# DevPulse SDK

The SDK feeds the **Users, Premium users, Sources, Notifications, Feedback, Crashes and Logs**
pages. Each application has its own **ingest key** (Applications → your app → SDK). The key can
only add data to that application and cannot read anything, so it is safe to ship inside the app.
If it leaks, press **New key**: the old one stops working at once.

Data is collected on every plan; the pages that show it are part of Pro.

- JavaScript / TypeScript / React Native: copy [`sdk/js/devpulse.ts`](../sdk/js/devpulse.ts).
- Any other platform (Kotlin, Swift, Flutter, Unity, a backend): plain HTTPS + JSON as below.

## Requests

```
POST https://<your-devpulse>/api/ingest/v1/<endpoint>
Content-Type: application/json
X-DevPulse-Key: dpk_…
```

Every body may carry this context (all optional except where noted):

| Field | Meaning |
|---|---|
| `user_id` | Your id for the user (or an anonymous install id). Max 128 chars. |
| `platform` | `ios`, `android` or `web` |
| `app_version` | e.g. `2.4.1` |
| `device` | e.g. `Samsung Galaxy S23 · Android 14` |

Responses are `202 Accepted`. `401` means a missing or unknown key, `422` an invalid body, `429`
more than 600 requests a minute for the application. CORS is open, so web apps can call it directly.

| Endpoint | Body | Notes |
|---|---|---|
| `/identify` | `user_id` (required), `email`, `name`, `auth_provider`, `country` (2 letters), `language`, `source`, `campaign`, `premium: {active, source: store\|grant\|trial, until}`, `properties: {}` | Call on sign-in and when anything changes. The **first** `source`/`campaign` is kept: it is where the user came from (`instagram`, `tiktok`, `store_search`, `google_ads`, `referral`, `direct`, …). |
| `/events` | `events: [{name, properties, ts}]` (1–100) | `session_start` counts a session. `first_open`, `signup`, `paywall_view`, `purchase` are good standard names. |
| `/logs` | `logs: [{level: debug\|info\|warning\|error, message, context, data, ts}]` (1–100) | Kept 30 days (`LOG_RETENTION_DAYS`). |
| `/crash` | `message` (required), `stack_trace`, `ts` | Grouped by the error's first line and top 5 stack frames; addresses and numbers are ignored. A new occurrence reopens a resolved group. |
| `/feedback` | `message` (required), `category: bug\|idea\|question\|praise\|other`, `email`, `rating` (1–5) | |
| `/push-token` | `user_id` (required), `token` | The Firebase Cloud Messaging registration token. |
| `/delete-user` | `user_id` (required), `reason`, `note` | The user deleted their account: name, e-mail, device, properties and push tokens are erased; an anonymous row stays counted with the reason (`not_using`, `missing_feature`, `bugs`, `hard_to_use`, `too_expensive`, `other_app`, `privacy`, `new_account`, `other`). |

`ts` is an ISO-8601 time; without it the server's time is used.

## Examples

### Kotlin (Android, OkHttp)

```kotlin
val json = "application/json".toMediaType()
fun devpulse(path: String, body: JSONObject) {
    body.put("user_id", userId).put("platform", "android").put("app_version", BuildConfig.VERSION_NAME)
        .put("device", "${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE}")
    val req = Request.Builder().url("$DEVPULSE/api/ingest/v1/$path")
        .header("X-DevPulse-Key", DEVPULSE_KEY).post(body.toString().toRequestBody(json)).build()
    client.newCall(req).enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) {}
        override fun onResponse(call: Call, response: Response) { response.close() }
    })
}

devpulse("identify", JSONObject().put("email", user.email).put("source", installSource))
devpulse("events", JSONObject().put("events", JSONArray().put(JSONObject().put("name", "session_start"))))

// Crashes: report on the next launch what the default handler caught.
val previous = Thread.getDefaultUncaughtExceptionHandler()
Thread.setDefaultUncaughtExceptionHandler { t, e ->
    prefs.edit().putString("crash", e.toString() + "\n" + e.stackTraceToString()).commit()
    previous?.uncaughtException(t, e)
}
```

### Swift (iOS)

```swift
func devpulse(_ path: String, _ body: [String: Any]) {
    var payload = body
    payload["user_id"] = userId
    payload["platform"] = "ios"
    payload["app_version"] = Bundle.main.infoDictionary?["CFBundleShortVersionString"]
    var req = URLRequest(url: URL(string: "\(devpulseURL)/api/ingest/v1/\(path)")!)
    req.httpMethod = "POST"
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.setValue(devpulseKey, forHTTPHeaderField: "X-DevPulse-Key")
    req.httpBody = try? JSONSerialization.data(withJSONObject: payload)
    URLSession.shared.dataTask(with: req).resume()
}

devpulse("identify", ["email": email, "premium": ["active": isPro, "source": "store"]])
devpulse("events", ["events": [["name": "session_start"]]])
```

### Flutter (Dart)

```dart
Future<void> devpulse(String path, Map<String, dynamic> body) => http.post(
      Uri.parse('$devpulseUrl/api/ingest/v1/$path'),
      headers: {'Content-Type': 'application/json', 'X-DevPulse-Key': devpulseKey},
      body: jsonEncode({'user_id': userId, 'platform': Platform.isIOS ? 'ios' : 'android', ...body}),
    );

FlutterError.onError = (details) => devpulse('crash',
    {'message': details.exceptionAsString(), 'stack_trace': details.stack.toString()});
```

## Push notifications

DevPulse sends through **Firebase Cloud Messaging**, which reaches Android and iOS apps that use
the Firebase Messaging SDK.

1. Firebase console → Project settings → Service accounts → **Generate new private key**.
2. DevPulse → Applications → your app → SDK → paste the JSON → Save. It is stored encrypted.
3. In the app, send the FCM token with `/push-token` after the user allows notifications.
4. Notifications page → choose the app, the audience (everyone, premium, free, inactive 14+ days)
   and send. Tokens Firebase reports as unregistered are removed automatically.

## Privacy

You decide what to send. Do not send passwords, payment details or the content users create.
`/delete-user` (or **Erase personal data** on a user's profile) removes personal fields. Logs,
events and crashes are deleted after `LOG_RETENTION_DAYS` (30), `EVENT_RETENTION_DAYS` (180) and
`CRASH_RETENTION_DAYS` (90). Mention DevPulse as a processor in your app's privacy policy.
