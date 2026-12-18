// Corner Pocket — online play via PeerJS room codes.
// Host is authoritative. Only shot parameters and ball-in-hand placements travel over the
// wire; both peers run the same deterministic simulation and compare a position hash after
// every shot. On a mismatch the guest asks and the host sends its full table state.
// Everything here is defensive: if the PeerJS broker is unreachable the game simply
// reports it and stays fully playable offline.

const PREFIX = 'dng-cornerpocket-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export class Net {
  constructor(handlers) {
    this.h = handlers;      // { status(text, kind), message(obj), closed(reason), connected(isHost) }
    this.peer = null; this.conn = null; this.isHost = false; this.code = ''; this.closedByUs = false;
  }

  static available() { return typeof window.Peer === 'function'; }

  host() {
    if (!Net.available()) { this.fail('Online play is unavailable (PeerJS not loaded).'); return; }
    this.isHost = true;
    this.code = Array.from({ length: 5 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
    this.h.status('Contacting the matchmaking server…', 'wait');
    try {
      this.peer = new window.Peer(PREFIX + this.code, { debug: 0 });
    } catch (e) { this.fail('Could not start online play.'); return; }
    this.armTimeout('Couldn’t reach the matchmaking server. Check your connection and try again.');
    this.peer.on('open', () => {
      this.clearTimeout();
      this.h.status(`Room code: ${this.code} — waiting for a friend to join…`, 'code');
    });
    this.peer.on('connection', (conn) => {
      if (this.conn) { try { conn.close(); } catch {} return; }
      this.attach(conn);
    });
    this.peer.on('error', (err) => this.onPeerError(err));
  }

  join(code) {
    if (!Net.available()) { this.fail('Online play is unavailable (PeerJS not loaded).'); return; }
    this.isHost = false;
    this.code = (code || '').trim().toUpperCase();
    if (this.code.length < 4) { this.fail('Enter the 5-character room code.'); return; }
    this.h.status('Connecting…', 'wait');
    try { this.peer = new window.Peer(undefined, { debug: 0 }); } catch (e) { this.fail('Could not start online play.'); return; }
    this.armTimeout('Couldn’t connect. Check the code and that the host is still waiting.');
    this.peer.on('open', () => {
      const conn = this.peer.connect(PREFIX + this.code, { reliable: true });
      this.attach(conn);
    });
    this.peer.on('error', (err) => this.onPeerError(err));
  }

  attach(conn) {
    this.conn = conn;
    conn.on('open', () => {
      this.clearTimeout();
      this.h.status('Connected!', 'ok');
      this.h.connected(this.isHost);
    });
    conn.on('data', (d) => {
      let msg = d;
      if (typeof d === 'string') { try { msg = JSON.parse(d); } catch { return; } }
      if (msg && typeof msg === 'object' && typeof msg.t === 'string') this.h.message(msg);
    });
    conn.on('close', () => this.closed('Your opponent left the table.'));
    conn.on('error', () => this.closed('The connection dropped.'));
  }

  onPeerError(err) {
    const type = err && err.type;
    if (type === 'peer-unavailable') this.fail('No table with that code. Check the code and try again.');
    else if (type === 'unavailable-id') this.fail('That room code is busy — try hosting again.');
    else if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') this.fail('Couldn’t reach the matchmaking server.');
    else if (this.conn && this.conn.open) this.closed('The connection dropped.');
    else this.fail('Online play failed to start.');
  }

  send(obj) {
    if (!this.conn || !this.conn.open) return false;
    try { this.conn.send(JSON.stringify(obj)); return true; } catch { return false; }
  }

  armTimeout(msg) { this.clearTimeout(); this.timer = setTimeout(() => this.fail(msg), 15000); }
  clearTimeout() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }

  fail(msg) {
    this.clearTimeout();
    this.destroy();
    this.h.status(msg, 'error');
  }

  closed(reason) {
    if (this.closedByUs) return;
    this.closedByUs = true;
    this.clearTimeout();
    this.destroy();
    this.h.closed(reason);
  }

  destroy() {
    this.closedByUs = true;
    try { if (this.conn) this.conn.close(); } catch {}
    try { if (this.peer) this.peer.destroy(); } catch {}
    this.conn = null; this.peer = null;
  }
}
