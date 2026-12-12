// Local server: the files in public/.
const server = Bun.serve({
  port: 5187,
  hostname: "localhost",
  async fetch(req) {
    const { pathname } = new URL(req.url);
    const file = Bun.file(`${import.meta.dir}/public${pathname === "/" ? "/index.html" : pathname}`);
    return (await file.exists()) ? new Response(file) : new Response("Not found", { status: 404 });
  },
});
console.log(`zoomies on ${server.url}`);
