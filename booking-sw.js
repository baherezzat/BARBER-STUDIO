self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.mode !== "navigate" || new URL(request.url).pathname !== "/") return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>GENTLE ROOM</title><body style="background:#211a17;color:#efcc90;font:20px system-ui;padding:2rem"><h1>GENTLE ROOM</h1><p>اتصل بالإنترنت لعرض الخدمات والحجز.</p><a href="/" style="color:inherit">إعادة المحاولة</a></body></html>',
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  )));
});
