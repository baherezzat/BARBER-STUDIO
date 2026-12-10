self.addEventListener("fetch", event => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gentle Room</title><body style="background:#211a17;color:#efcc90;font:20px system-ui;padding:2rem"><h1>Gentle Room</h1><p>اتصل بالإنترنت لفتح لوحة التحكم.</p><a style="color:inherit" href="/admin">إعادة المحاولة</a></body></html>',
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  )));
});
