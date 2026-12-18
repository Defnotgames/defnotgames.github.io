// Grandmaster 3D — online play over PeerJS (room codes). Small and defensive: if the broker is
// unreachable the rest of the game is unaffected.
const PREFIX = 'dng-chess3d-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

export class Net {
  constructor(handlers) {
    this.h = handlers; // { onStatus(text), onOpen(role), onMessage(msg), onClose(reason) }
    this.peer = null; this.conn = null; this.role = null; this.closed = false;
  }
  available() { return typeof window.Peer === 'function'; }

  host() {
    if (!this.available()) { this.fail('Online play is unavailable (PeerJS failed to load).'); return null; }
    this.role = 'host';
    const code = randomCode();
    this.code = code;
    this.h.onStatus?.('Connecting to the matchmaking server…');
    try { this.peer = new window.Peer(PREFIX + code, { debug: 0 }); } catch (e) { this.fail('Could not start online play.'); return null; }
    this.peer.on('open', () => this.h.onStatus?.(`Room code ${code} — waiting for your friend to join…`));
    this.peer.on('connection', (c) => {
      if (this.conn) { try { c.close(); } catch {} return; }
      this.bind(c);
    });
    this.peer.on('error', (e) => this.onPeerError(e));
    this.peer.on('disconnected', () => { if (!this.conn) this.h.onStatus?.('Lost the matchmaking server, retrying…'); try { this.peer.reconnect(); } catch {} });
    this.timeout(20000);
    return code;
  }

  join(code) {
    if (!this.available()) { this.fail('Online play is unavailable (PeerJS failed to load).'); return; }
    this.role = 'guest';
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) { this.fail('Please enter the 5-character room code.'); return; }
    this.h.onStatus?.('Connecting…');
    try { this.peer = new window.Peer(undefined, { debug: 0 }); } catch (e) { this.fail('Could not start online play.'); return; }
    this.peer.on('open', () => {
      this.h.onStatus?.(`Joining room ${code}…`);
      const c = this.peer.connect(PREFIX + code, { reliable: true });
      this.bind(c);
    });
    this.peer.on('error', (e) => this.onPeerError(e));
    this.timeout(20000);
  }

  timeout(ms) {
    clearTimeout(this.tmo);
    this.tmo = setTimeout(() => {
      if (!this.peer || this.closed) return;
      if (!this.peer.open && !this.conn) this.fail('Could not reach the matchmaking server. Check your connection and try again.');
    }, ms);
  }

  onPeerError(e) {
    const t = e && e.type;
    if (t === 'peer-unavailable') this.fail('No game found with that code.');
    else if (t === 'unavailable-id') this.fail('That room code is taken — please try hosting again.');
    else if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') this.fail('Could not reach the matchmaking server.');
    else this.fail('Connection error' + (t ? ` (${t})` : '') + '.');
  }

  bind(c) {
    this.conn = c;
    c.on('open', () => { clearTimeout(this.tmo); this.h.onOpen?.(this.role); });
    c.on('data', (d) => {
      let msg = d;
      if (typeof d === 'string') { try { msg = JSON.parse(d); } catch { return; } }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
      this.h.onMessage?.(msg);
    });
    c.on('close', () => this.fail('Your opponent disconnected.'));
    c.on('error', () => this.fail('The connection to your opponent was lost.'));
  }

  send(msg) {
    try { if (this.conn && this.conn.open) { this.conn.send(JSON.stringify(msg)); return true; } } catch {}
    return false;
  }

  fail(reason) {
    if (this.closed) return;
    this.closed = true;
    this.destroy();
    this.h.onClose?.(reason);
  }

  destroy() {
    this.closed = true;
    clearTimeout(this.tmo);
    try { this.conn && this.conn.close(); } catch {}
    try { this.peer && this.peer.destroy(); } catch {}
    this.conn = null; this.peer = null;
  }
}
