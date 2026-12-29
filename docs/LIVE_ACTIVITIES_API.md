# Live Activities API

Any program on your PC can show its progress on Bloom's Island, and small cards on the
desktop: a build, a render, a backup, a script you wrote five minutes ago.

It is off until you turn it on, it only listens on this PC, and it only carries **data to
show**. Nothing you send can run a command, open a link or load a picture.

[En español, en corto](#en-español-en-corto)

## Quick start

1. In Bloom, open **Settings → Tools → Open platform** and turn on **Let other programs send
   activities**.
2. Bloom writes the address and the key to `%APPDATA%\com.sehaz.bloom\api.json`:

   ```json
   { "port": 53817, "token": "…64 hexadecimal digits…" }
   ```

3. Send something. In PowerShell:

   ```powershell
   $api = Get-Content "$env:APPDATA\com.sehaz.bloom\api.json" -Raw | ConvertFrom-Json
   $body = @{ id = 'hello'; title = 'Hello from PowerShell'; progress = 0.4 } | ConvertTo-Json
   Invoke-RestMethod "http://127.0.0.1:$($api.port)/v1/activities" -Method Post `
       -Headers @{ Authorization = "Bearer $($api.token)" } `
       -ContentType 'application/json' -Body $body
   ```

**Read `api.json` every time your program starts.** Bloom tries to keep the same port, but
takes another one if it is busy, and the key changes when you choose *Change the token*.

## Requests

| Request | What it does |
| --- | --- |
| `POST /v1/activities` | Shows an activity, or updates the one with that `id` |
| `DELETE /v1/activities/:id` | Takes it away |
| `POST /v1/cards` | Keeps a card, or replaces the one with that `id` |
| `DELETE /v1/cards/:id` | Takes it away |

Every request needs:

- `Authorization: Bearer <token>`
- With `POST`, `Content-Type: application/json` and a `Content-Length`

It is a deliberately small HTTP/1.1 server: one request per connection, no `chunked` bodies and
no CORS. A request with an `Origin` header is refused, so **a web page cannot use it**, not even
one open on this PC.

| Limit | |
| --- | --- |
| Body | 32 KB |
| Requests | 60 every 10 seconds, counting the refused ones |
| At the same time | 20 activities and 20 cards |
| Time to send a request | 2 seconds |

A `200` answers with the id: `{ "id": "build" }`. When something is wrong with what you sent,
the body says what: `{ "error": "title: it is empty" }`. The other answers may come without a
body.

| Status | Why |
| --- | --- |
| `400` | The JSON is not valid, or a field is wrong, unknown or missing |
| `401` | The key is missing or is an old one: read `api.json` again |
| `403` | It comes from a web page, or is addressed to another host |
| `404` | There is nothing with that id, or the path does not exist |
| `405` | Neither `POST` nor `DELETE` |
| `409` | There are already 20 |
| `411`, `413`, `415` | No `Content-Length`, more than 32 KB, or not `application/json` |
| `429` | Too many requests: wait a few seconds |

## Activities

```json
{
  "id": "render",
  "title": "Rendering scene 4",
  "subtitle": "Frame 120 of 300",
  "progress": 0.4,
  "state": "live",
  "accent": "#7c5cff",
  "ttl": 120
}
```

| Field | | |
| --- | --- | --- |
| `title` | required | One line, up to 80 characters |
| `id` | optional | 1 to 64 letters, digits, `.`, `_` or `-`. Without it Bloom makes one up and answers with it |
| `subtitle` | optional | One line, up to 120 characters |
| `progress` | optional | From `0` to `1`: `0.4` is 40 % |
| `state` | optional | `live` (the default), `recording`, `downloading`, `waiting` or `done` |
| `accent` | optional | A color as `#rrggbb` |
| `ttl` | optional | Seconds it stays without news, from 5 to 86400. By default 600, and 10 when it is `done` |

A field that is not in the table is refused. Each `POST` replaces the whole activity and starts
its `ttl` again, so a program that crashes does not leave its progress there forever.

To finish, send it once more with `"state": "done"`, and it goes away by itself.

## Cards

A Bloom Card is a small widget described with data. It rests on the desktop: in **Settings →
Island → Desktop → Desktop widgets**, write the `id` you send it with and choose *Add*.

```json
{
  "id": "pc",
  "card": {
    "version": 1,
    "title": "Render box",
    "accent": "#7c5cff",
    "body": [
      { "type": "metric", "label": "GPU", "value": "61", "unit": "°C", "tone": "warn" },
      { "type": "bar", "label": "VRAM", "value": 0.72 },
      { "type": "sparkline", "label": "FPS", "values": [58, 60, 59, 61, 60] },
      {
        "type": "list",
        "direction": "row",
        "items": [
          { "type": "badge", "text": "Online", "tone": "good" },
          { "type": "text", "text": "Up for 3 days", "size": "small", "muted": true }
        ]
      }
    ]
  }
}
```

| Piece | Fields (`?`: optional) |
| --- | --- |
| `text` | `text` (200), `size?`: `small`, `normal` or `large`, `muted?`: true or false |
| `metric` | `label` (60), `value` (40, a text), `unit?` (12), `tone?` |
| `bar` | `value` from `0` to `1`, `label?` (60), `tone?` |
| `sparkline` | `values`: 2 to 120 numbers, `label?` (60) |
| `badge` | `text` (40), `tone?` |
| `list` | `items`: more pieces, `direction?`: `column` or `row` |

In brackets, the most characters it can have. `tone` is `normal`, `good`, `warn` or `bad`.

The schema is closed: a card with an unknown field, HTML, a link, hidden characters, more than
40 pieces or lists more than 6 deep **is not drawn at all**. The colors, the font and the shapes
come from the look the person chose.

Bloom answers `200` when it has kept the card, before looking at its pieces. If the widget keeps
saying that it is waiting for data, the card did not pass: check it against the table.

Cards are kept in memory. They go away when Bloom closes or the API is turned off, so send
yours again from time to time.

## Examples

### curl (Git Bash)

```sh
api="$APPDATA/com.sehaz.bloom/api.json"
port=$(grep -o '"port": *[0-9]*' "$api" | grep -o '[0-9]*$')
token=$(grep -o '"token": *"[^"]*"' "$api" | cut -d'"' -f4)

curl -s "http://127.0.0.1:$port/v1/activities" \
  -H "Authorization: Bearer $token" -H "Content-Type: application/json" \
  -d '{"id":"backup","title":"Backup","state":"downloading","progress":0.25}'

curl -s -X DELETE "http://127.0.0.1:$port/v1/activities/backup" -H "Authorization: Bearer $token"
```

### Python

```python
import json, os, time, urllib.request

with open(os.path.expandvars(r"%APPDATA%\com.sehaz.bloom\api.json"), encoding="utf-8") as file:
    api = json.load(file)

def show(**activity):
    urllib.request.urlopen(urllib.request.Request(
        f"http://127.0.0.1:{api['port']}/v1/activities",
        data=json.dumps(activity).encode(),
        headers={"Authorization": f"Bearer {api['token']}", "Content-Type": "application/json"},
    ), timeout=5).close()

for step in range(5):
    show(id="train", title="Training", subtitle=f"Epoch {step + 1} of 5", progress=step / 5)
    time.sleep(1)
show(id="train", title="Training finished", state="done")
```

### Node or Bun

```js
import { readFile } from "node:fs/promises";

const file = `${process.env.APPDATA}\\com.sehaz.bloom\\api.json`;
const { port, token } = JSON.parse(await readFile(file, "utf8"));

const answer = await fetch(`http://127.0.0.1:${port}/v1/cards`, {
	method: "POST",
	headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
	body: JSON.stringify({
		id: "tests",
		card: {
			version: 1,
			title: "Tests",
			body: [{ type: "metric", label: "Passing", value: "128", tone: "good" }]
		}
	})
});
if (!answer.ok) console.error(answer.status, await answer.text());
```

## Good manners

- Send news when something changes, once a second at most.
- If Bloom does not answer, go on with your work: nobody has to have it open.
- The key is what tells your programs from the rest. Do not put it in a repository or send it to
  another PC. If it got out, choose **Change the token**: the old one stops working at once.
- What you send can be seen by whoever looks at the screen. Leave passwords and private names out.

## En español, en corto

1. Prendé **Ajustes → Herramientas → Plataforma abierta → Recibir actividades de otros
   programas**. Viene apagado.
2. Leé el puerto y la clave de `%APPDATA%\com.sehaz.bloom\api.json` cada vez que arranque tu
   programa.
3. Mandá un `POST` a `http://127.0.0.1:<puerto>/v1/activities` con la clave en
   `Authorization: Bearer <token>` y un JSON con `title`. El progreso va de `0` a `1`.
4. Para terminar, mandalo otra vez con `"state": "done"`.

Solo escucha en tu PC, no responde a páginas web y lo que llega son datos para mostrar: no puede
ejecutar nada.
