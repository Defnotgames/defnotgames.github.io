// Glow Puck — online play over PeerJS room codes. Host is authoritative.
// Kept small and defensive: if the broker is unreachable the game simply reports it.

const PREFIX = 'dng-glowpuck-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function makeCode(n = 5) {
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHABET[(Math.random() * ALPHABET.length) | 0];
  return s;
}

export class Net {
  constructor(h) {
    this.h = h; // { onStatus(text), onOpen(), onData(msg), onClose(reason), onError(text) }
    this.peer = null;
    this.conn = null;
    this.role = null;
    this.closed = false;
    this.timer = 0;
  }

  get available() { return typeof window.Peer === 'function'; }

  _fail(text) {
    if (this.closed) return;
    this.h.onError?.(text);
    this.close();
  }

  _armTimeout(ms, text) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this._fail(text), ms);
  }

  host(retries = 3) {
    if (!this.available) return this._fail('Online play is unavailable (PeerJS failed to load).');
    this.role = 'host';
    this.code = makeCode();
    this.h.onStatus?.('Contacting matchmaking server…');
    this._armTimeout(12000, 'Could not reach the matchmaking server. Check your connection and try again.');
    let peer;
    try { peer = new window.Peer(PREFIX + this.code, { debug: 0 }); } catch (e) { return this._fail('Online play is unavailable here.'); }
    this.peer = peer;
    peer.on('open', () => {
      clearTimeout(this.timer);
      this.h.onStatus?.('WAITING', this.code);
    });
    peer.on('connection', (conn) => {
      if (this.conn) { try { conn.close(); } catch {} return; }
      this._bind(conn);
    });
    peer.on('error', (err) => {
      if (err && err.type === 'unavailable-id' && retries > 0) {
        try { peer.destroy(); } catch {}
        this.peer = null;
        return this.host(retries - 1);
      }
      this._fail(describe(err));
    });
    peer.on('disconnected', () => { if (!this.conn) this._fail('Lost contact with the matchmaking server.'); });
  }

  join(code) {
    if (!this.available) return this._fail('Online play is unavailable (PeerJS failed to load).');
    this.role = 'guest';
    code = String(code || '').trim().toUpperCase();
    if (code.length < 4) return this._fail('Enter the room code shown on the host screen.');
    this.h.onStatus?.('Contacting matchmaking server…');
    this._armTimeout(15000, 'Could not connect. Check the code and that the host is still waiting.');
    let peer;
    try { peer = new window.Peer({ debug: 0 }); } catch { return this._fail('Online play is unavailable here.'); }
    this.peer = peer;
    peer.on('open', () => {
      this.h.onStatus?.('Joining room ' + code + '…');
      let conn;
      try { conn = peer.connect(PREFIX + code, { serialization: 'json', reliable: true }); } catch { return this._fail('Could not connect to that room.'); }
      this._bind(conn);
    });
    peer.on('error', (err) => this._fail(describe(err)));
  }

  _bind(conn) {
    this.conn = conn;
    conn.on('open', () => {
      clearTimeout(this.timer);
      this.h.onOpen?.();
    });
    conn.on('data', (d) => { if (d && typeof d === 'object') this.h.onData?.(d); });
    conn.on('close', () => { if (!this.closed) { this.h.onClose?.('Your opponent left the match.'); this.close(); } });
    conn.on('error', () => { if (!this.closed) { this.h.onClose?.('Connection to your opponent was lost.'); this.close(); } });
  }

  send(msg) {
    const c = this.conn;
    if (!c || !c.open) return;
    try { c.send(msg); } catch {}
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    try { this.conn && this.conn.close(); } catch {}
    try { this.peer && this.peer.destroy(); } catch {}
    this.conn = null; this.peer = null;
  }
}

function describe(err) {
  const t = err && err.type;
  if (t === 'peer-unavailable') return 'No game found with that code. Check it and try again.';
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Could not reach the matchmaking server. Check your connection and try again.';
  if (t === 'browser-incompatible') return 'This browser does not support online play.';
  return 'Online connection failed' + (t ? ` (${t}).` : '.');
}
