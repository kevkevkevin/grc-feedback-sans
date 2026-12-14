import http from 'node:http';
import handler from './app.mjs';

const server = http.createServer(handler);
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
server.listen(port, host, () => console.log(`GRC feedback is ready at http://localhost:${server.address().port}`));
