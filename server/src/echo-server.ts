import * as net from 'net';

const ECHO_PORT = parseInt(process.env.ECHO_PORT || '9000', 10);

let echoServer: net.Server | null = null;

export function startEchoServer(): void {
  if (echoServer) {
    console.log('[Echo] Server already running');
    return;
  }

  echoServer = net.createServer((socket) => {
    const remoteAddr = socket.remoteAddress;
    const remotePort = socket.remotePort;
    console.log(`[Echo] New connection from ${remoteAddr}:${remotePort}`);

    socket.on('data', (data) => {
      console.log(`[Echo] Received ${data.length} bytes from ${remoteAddr}:${remotePort}`);
      socket.write(data); // Echo back
    });

    socket.on('close', () => {
      console.log(`[Echo] Connection closed from ${remoteAddr}:${remotePort}`);
    });

    socket.on('error', (err) => {
      console.error(`[Echo] Error from ${remoteAddr}:${remotePort}:`, err.message);
    });
  });

  echoServer.listen(ECHO_PORT, '127.0.0.1', () => {
    console.log(`[Echo] Server listening on 127.0.0.1:${ECHO_PORT}`);
  });

  echoServer.on('error', (err) => {
    console.error('[Echo] Server error:', err.message);
  });
}

export function stopEchoServer(): void {
  if (echoServer) {
    echoServer.close();
    echoServer = null;
    console.log('[Echo] Server stopped');
  }
}
