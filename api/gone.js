// 410 Gone for retired draft URLs. vercel.json routes rewrite those paths here.

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page removed | TruShine Services</title>
</head>
<body style="font-family:Georgia,serif;max-width:40rem;margin:3rem auto;padding:0 1.25rem;line-height:1.5;color:#142033">
<main>
<h1>This page has been removed</h1>
<p>The draft at this address is no longer published.</p>
<p><a href="/">TruShine Services home</a> · <a href="/locations">Service locations</a> · <a href="/assessment">Request an assessment</a></p>
</main>
</body>
</html>`;

export default function handler(req, res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.status(410).send(HTML);
}
