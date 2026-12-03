// WebRTC Peer-to-Peer Multiplayer Manager (PC <-> iPad over Internet via PeerJS)
// Zero custom backend required — works natively on GitHub Pages HTTPS!

const ROOM_PREFIX = 'hrd3d-match-';

export class OnlineMatch {
  constructor(callbacks = {}) {
    this.peer = null;
    this.conn = null;
    this.role = null; // 'host' (away) | 'guest' (home)
    this.roomCode = '';
    this.connected = false;
    this.onStatus = callbacks.onStatus || (() => {});
    this.onMessage = callbacks.onMessage || (() => {});
    this.onDisconnect = callbacks.onDisconnect || (() => {});
  }

  _ensurePeerJs() {
    if (typeof window.Peer !== 'function') {
      throw new Error('網路模組尚未載入，請重新整理頁面後再試。');
    }
  }

  destroy() {
    this.connected = false;
    try { this.conn?.close(); } catch {}
    try { this.peer?.destroy(); } catch {}
    this.conn = null;
    this.peer = null;
    this.role = null;
    this.roomCode = '';
  }

  hostRoom(customCode = '') {
    this._ensurePeerJs();
    this.destroy();
    this.role = 'host';
    this.roomCode = customCode || String(Math.floor(1000 + Math.random() * 9000));
    const peerId = `${ROOM_PREFIX}${this.roomCode}`;

    this.onStatus('connecting', `正在建立房間 ${this.roomCode}...`);

    return new Promise((resolve, reject) => {
      const peer = new window.Peer(peerId, { debug: 0 });
      this.peer = peer;
      let opened = false;

      peer.on('open', () => {
        opened = true;
        this.onStatus('waiting', `房間已建立！房號：${this.roomCode}（等待 iPad / 對手加入...）`);
        resolve(this.roomCode);
      });

      peer.on('connection', (conn) => {
        if (this.conn && this.connected) {
          conn.close();
          return;
        }
        this._bindConnection(conn);
      });

      peer.on('error', (err) => {
        const msg = err?.type === 'unavailable-id'
          ? '房號重複，請再試一次'
          : `連線錯誤：${err?.message || err?.type || '未知錯誤'}`;
        this.onStatus('error', msg);
        if (!opened) reject(new Error(msg));
      });
    });
  }

  joinRoom(code) {
    this._ensurePeerJs();
    this.destroy();
    const cleanCode = String(code || '').replace(/\D/g, '').slice(0, 6);
    if (!cleanCode) return Promise.reject(new Error('請輸入正確的 4 碼房號'));

    this.role = 'guest';
    this.roomCode = cleanCode;
    const hostPeerId = `${ROOM_PREFIX}${cleanCode}`;
    this.onStatus('connecting', `正在連線至房間 ${cleanCode}...`);

    return new Promise((resolve, reject) => {
      const peer = new window.Peer(undefined, { debug: 0 });
      this.peer = peer;
      let settled = false;

      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.onStatus('error', `找不到房間 ${cleanCode} 或連線逾時，請確認房號`);
          reject(new Error('連線逾時'));
        }
      }, 14000);

      peer.on('open', () => {
        const conn = peer.connect(hostPeerId, { reliable: true });
        this._bindConnection(conn, () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            resolve(cleanCode);
          }
        });
      });

      peer.on('error', (err) => {
        const msg = err?.type === 'peer-unavailable'
          ? `找不到房間 ${cleanCode}，請確認對方已建立房間`
          : `連線錯誤：${err?.message || err?.type || '未知錯誤'}`;
        this.onStatus('error', msg);
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          reject(new Error(msg));
        }
      });
    });
  }

  _bindConnection(conn, onOpenExtra) {
    this.conn = conn;
    conn.on('open', () => {
      this.connected = true;
      this.onStatus('connected', `已連線成功！房間 ${this.roomCode}`);
      if (onOpenExtra) onOpenExtra();
    });
    conn.on('data', (data) => {
      if (data && typeof data === 'object') {
        this.onMessage(data);
      }
    });
    conn.on('close', () => {
      this.connected = false;
      this.onStatus('disconnected', '對手已中斷連線');
      this.onDisconnect();
    });
    conn.on('error', () => {
      this.connected = false;
      this.onStatus('error', '對戰連線中斷');
      this.onDisconnect();
    });
  }

  send(msg) {
    if (this.conn && this.connected) {
      try {
        this.conn.send(msg);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}
