/* ระบบรายงานความเสี่ยง NAH — Frontend (Vue 3, no build step) */
(function () {
  'use strict';

  const CFG = Object.assign({
    API_URL: '', SESSION_HOURS: 6, SUBJECT_SUGGESTIONS: [], SUBJECT_TITLES: {},
    UNITS: ['3A', '3B', 'ER', 'ICU', 'พิเศษ 5', 'พยาธิ', 'สาธารณูปโภค', 'OPD', 'ไตเทียม', 'MRI', 'ห้องเจาะเลือด']
  }, window.NAH_CONFIG || {});
  const UNITS = CFG.UNITS;
  const FIX_STATUS = ['แก้ไขได้', 'แก้ไขไม่ได้'];
  const MAX_IMAGES = 5, MAX_IMAGE_MB = 5;
  const DEMO = !String(CFG.API_URL || '').trim();

  const STATUS = ['รอดำเนินการ', 'กำลังดำเนินการ', 'เสร็จสิ้น'];
  const PROGRAMS = ['PCT', 'IC', 'PTC', 'ENV', 'HRD', 'Lab', 'ETHIC', 'IT', 'เวชระเบียน', 'อื่นๆ'];
  const CLINICAL = [
    { v: 'A', t: 'ยังไม่เกิด แต่มีโอกาส' },
    { v: 'B', t: 'เกิดแต่ไม่ถึงผู้ป่วย' },
    { v: 'C', t: 'ถึงผู้ป่วย แต่ไม่เกิดอันตราย' },
    { v: 'D', t: 'ต้องเฝ้าระวังเพิ่มขึ้น' },
    { v: 'E', t: 'เกิดอันตรายชั่วคราว/ต้องรักษา' },
    { v: 'F', t: 'นอน รพ. นานขึ้น' },
    { v: 'G', t: 'เกิดความพิการถาวร' },
    { v: 'H', t: 'ต้องช่วยกู้ชีพ' },
    { v: 'I', t: 'เสียชีวิต' }
  ];
  const SUPPORT = [
    { v: '1', t: 'ผลกระทบน้อยมาก' }, { v: '2', t: 'ผลกระทบเล็กน้อย' }, { v: '3', t: 'ผลกระทบปานกลาง' },
    { v: '4', t: 'ผลกระทบสูง' }, { v: '5', t: 'ผลกระทบรุนแรงมาก/วิกฤต' }
  ];
  const SEV_RANK = { none: 0, low: 1, mid: 2, high: 3 };
  const SEV_LABEL = { none: 'ยังไม่ระบุ', low: 'ต่ำ', mid: 'กลาง', high: 'สูง' };

  /* ---------------- helpers ---------------- */
  const pad = (n, l) => String(n).padStart(l || 2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const nowIso = () => { const d = new Date(); return ymd(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); };
  const blankForm = name => ({ date: '', hn: '', detail: '', fixStatus: FIX_STATUS[0], result: '', initialFix: '', fixPlan: '', responsiblePerson: '', reporterName: name || '', images: [] });
  const progList = r => String(r.relatedProgram || '').split(',').map(x => x.trim()).filter(Boolean);
  /* ชนิดความเสี่ยง ตรวจจากคำสำคัญในรายละเอียดรายงาน (รายงานเดียวอาจตรงหลายชนิด) */
  const RISK_TYPES = [
    { id: 'hemolysis', label: 'Hemolysis', re: /hemoly|เม็ดเลือดแดงแตก/i },
    { id: 'clot', label: 'Clot', re: /clot|เป็นลิ่ม|ลิ่มเลือด/i },
    { id: 'volume', label: 'ปริมาตรไม่เหมาะสม', re: /ปริมาตร|เลือดน้อย|เลือดไม่พอ|volume/i },
    { id: 'tube', label: 'หลอดผิดชนิด', re: /หลอดผิด|ผิดหลอด|ชนิดหลอด|ใช้หลอด/ },
    { id: 'label', label: 'ฉลาก/สติกเกอร์ผิด', re: /สติ(ก)?เกอร์|ฉลาก|ติดผิด|ผิดคน|สลับ/ },
    { id: 'order', label: 'Order/ใบนัดไม่ตรง', re: /order|ออเดอร์|ใบนัด|ไม่มีการสั่ง/i },
    { id: 'nokey', label: 'ไม่คีย์รายการ', re: /ไม่(ได้)?\s?(คีย์|key)|ลืม\s?(คีย์|key)|คีย์(ไม่ครบ|ตกหล่น)|ไม่มีรายการ(ตรวจ|สั่ง)/i },
    { id: 'packing', label: 'บรรจุ/ปนเปื้อน', re: /ปิดฝา|ปนเปื้อน|เลอะ|กระสวย|biohazard|รั่ว/i },
    { id: 'nospec', label: 'ไม่มีสิ่งส่งตรวจ', re: /ไม่มีสิ่งส่งตรวจ|ไม่พบสิ่งส่งตรวจ|ไม่ได้ส่งสิ่งส่งตรวจ/ },
    { id: 'env', label: 'ไฟฟ้า/น้ำ/สิ่งแวดล้อม', re: /ไฟดับ|ไฟตก|ไฟกระพริบ|น้ำไม่|UPS|แอร์|อุณหภูมิ/i },
    { id: 'equip', label: 'เครื่องมือ/ผลตรวจผิด', re: /เครื่อง.{0,12}(เสีย|ขัดข้อง|ใช้ไม่ได้)|ผลผิด|ผลตรวจผิด|calibrat/i }
  ];
  const typesOf = r => {
    const t = String((r && r.detail) || '');
    const ids = RISK_TYPES.filter(x => x.re.test(t)).map(x => x.id);
    return ids.length ? ids : ['other'];
  };
  const parseArr = v => { if (Array.isArray(v)) return v; try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const norm = r => Object.assign({}, r, { images: parseArr(r.images) });
  const fmtSize = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';

  /* ย่อรูปก่อนอัปโหลด (ด้านยาวสุด 1600px, JPEG) เพื่อให้ส่งเร็วและไม่เกินขีดจำกัดของ Apps Script */
  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const k = Math.min(1, 1600 / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }
  const clone = o => JSON.parse(JSON.stringify(o));

  function levelOf(clinical, support) {
    const c = clinical && 'ABCDEFGHI'.indexOf(clinical) >= 0 ? 'ABCDEFGHI'.indexOf(clinical) : -1;
    const s = Number(support) || 0;
    let a = 'none', b = 'none';
    if (c >= 4) a = 'high'; else if (c >= 2) a = 'mid'; else if (c >= 0) a = 'low';
    if (s >= 4) b = 'high'; else if (s === 3) b = 'mid'; else if (s >= 1) b = 'low';
    return SEV_RANK[a] >= SEV_RANK[b] ? a : b;
  }

  /* ---------------- storage (demo mode) ---------------- */
  const mem = {};
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return k in mem ? JSON.parse(mem[k]) : d; } },
    set(k, v) { const s = JSON.stringify(v); try { localStorage.setItem(k, s); } catch (e) { mem[k] = s; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { delete mem[k]; } }
  };

  /* ---------------- demo backend (mirrors Code.gs) ---------------- */
  function seedReports() {
    const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
    const items = [
      [1, 'LAB-01 : ติดฉลากหลอดเลือดผิดคน', 'พยาบาลติดฉลากหลอดเก็บเลือดสลับผู้ป่วย 2 ราย ตรวจพบก่อนส่งตรวจ', 'B', '2', 'Lab', 'เสร็จสิ้น'],
      [2, 'LAB-07 : ตู้เย็นเก็บน้ำยาอุณหภูมิเกินช่วงกำหนด', 'อุณหภูมิตู้เย็นน้ำยา Chemistry สูงกว่า 8°C นาน 3 ชั่วโมง', 'A', '4', 'ENV', 'กำลังดำเนินการ'],
      [4, 'IT-02 : ระบบ LIS ขัดข้องช่วงเช้า', 'ระบบ LIS เชื่อมต่อไม่ได้ 40 นาที ต้องบันทึกผลด้วยมือ', 'C', '3', 'IT', 'เสร็จสิ้น'],
      [6, 'PCT-04 : ผลวิกฤติรายงานล่าช้า', 'ผลโพแทสเซียมสูงผิดปกติแจ้งหอผู้ป่วยหลังพบค่า 25 นาที', 'E', '3', 'PCT', 'รอดำเนินการ'],
      [9, 'IC-03 : พบการปนเปื้อนบนโต๊ะปฏิบัติงาน', 'ตรวจพบรอยหกของตัวอย่างบนโต๊ะ ไม่ได้เช็ดทำความสะอาดตามขั้นตอน', 'B', '2', 'IC', 'เสร็จสิ้น'],
      [12, 'HRD-01 : เจ้าหน้าที่ใหม่ยังไม่ผ่านการประเมินสมรรถนะ', 'เจ้าหน้าที่ใหม่ปฏิบัติงานเดี่ยวก่อนผ่านการประเมิน', 'D', '4', 'HRD', 'กำลังดำเนินการ'],
      [15, 'เวชระเบียน-05 : ใบสั่งตรวจชื่อไม่ตรงกับตัวอย่าง', 'ชื่อบนใบสั่งตรวจต่างจากฉลากตัวอย่าง แก้ไขก่อนรายงานผล', 'B', '1', 'เวชระเบียน', 'รอดำเนินการ']
    ];
    return items.map((x, i) => {
      const d = day(x[0]);
      return {
        id: 'R' + d.getFullYear() + pad(d.getMonth() + 1) + '-' + pad(i + 1, 4),
        createdAt: ymd(d) + 'T09:00:00', date: ymd(d), riskCode: 'R' + d.getFullYear() + pad(d.getMonth() + 1) + '-' + pad(i + 1, 4), subject: x[1], detail: x[2],
        clinicalLevel: x[3], supportLevel: x[4], relatedProgram: x[5],
        initialFix: 'แจ้งหัวหน้างานและบันทึกเหตุการณ์', fixPlan: 'ทบทวนขั้นตอนปฏิบัติงานและอบรมทีม',
        responsiblePerson: 'ห้องเจาะเลือด', reporterName: 'ข้อมูลตัวอย่าง', status: x[6], updatedAt: '', updatedBy: '',
        fixStatus: 'แก้ไขได้', result: '', images: [], createdBy: 'demo'
      };
    });
  }

  const demoDb = {
    users() {
      let u = store.get('nah_demo_users');
      if (!u) {
        u = [
          { username: 'admin', password: 'admin1234', role: 'admin', status: 'active', displayName: 'ผู้ดูแลระบบ' },
          { username: 'user', password: 'user1234', role: 'user', status: 'active', displayName: 'เจ้าหน้าที่ห้องปฏิบัติการ' }
        ];
        store.set('nah_demo_users', u);
      }
      return u;
    },
    reports() {
      let r = store.get('nah_demo_reports');
      if (!r) { r = seedReports(); store.set('nah_demo_reports', r); }
      return r;
    }
  };

  function demoApi(req, me) {
    const ok = d => Object.assign({ success: true }, d);
    const no = m => ({ success: false, message: m });
    const needAdmin = () => (me && me.role === 'admin') ? null : no('ต้องใช้สิทธิ์ผู้ดูแลระบบ');

    if (req.action === 'login') {
      const u = demoDb.users().find(x => x.username.toLowerCase() === String(req.username).toLowerCase());
      if (!u || u.password !== req.password) return no('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      if (u.status !== 'active') return no('บัญชีถูกระงับการใช้งาน');
      return ok({ token: 'demo-' + Date.now(), user: { username: u.username, role: u.role, displayName: u.displayName } });
    }
    if (!me) return { success: false, code: 'AUTH', message: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' };

    switch (req.action) {
      case 'logout': return ok({});
      case 'listReports': return ok({ data: demoDb.reports().slice().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) });
      case 'saveReport': {
        const r = req.report, list = demoDb.reports();
        const now = new Date(), prefix = 'R' + now.getFullYear() + pad(now.getMonth() + 1) + '-';
        const seq = list.reduce((m, x) => x.id.indexOf(prefix) === 0 ? Math.max(m, Number(x.id.slice(prefix.length)) || 0) : m, 0) + 1;
        const id = prefix + pad(seq, 4);
        const saved = (r.images || []).slice(0, MAX_IMAGES).map((im, i) => {
          const fid = 'img-' + id + '-' + (i + 1);
          store.set('nah_demo_' + fid, 'data:' + im.mime + ';base64,' + im.data);
          return { id: fid, name: id + '_' + (i + 1) + '.jpg' };
        });
        const rec = Object.assign({}, r, {
          id, riskCode: id, createdAt: nowIso(), status: STATUS[0], updatedAt: '', updatedBy: '',
          relatedProgram: (r.relatedProgram || []).join(', '), images: saved, createdBy: me.username
        });
        list.push(rec); store.set('nah_demo_reports', list);
        return ok({ message: 'บันทึกรายงานเรียบร้อย (' + id + ')', data: rec });
      }
      case 'getImage': {
        const d = store.get('nah_demo_' + req.fileId);
        return d ? ok({ dataUrl: d }) : no('เปิดรูปไม่ได้');
      }
      case 'updateStatus': {
        const e = needAdmin(); if (e) return e;
        const list = demoDb.reports(), r = list.find(x => x.id === req.id);
        if (!r) return no('ไม่พบรายงานนี้');
        r.status = req.status; r.updatedAt = nowIso(); r.updatedBy = me.displayName;
        store.set('nah_demo_reports', list);
        return ok({ message: 'อัปเดตสถานะแล้ว', data: { id: r.id, status: r.status, updatedAt: r.updatedAt, updatedBy: r.updatedBy } });
      }
      case 'updateReport': {
        const e = needAdmin(); if (e) return e;
        const list = demoDb.reports(), r = list.find(x => x.id === req.id), d = req.report || {};
        if (!r) return no('ไม่พบรายงานนี้');
        const add = d.addImages || []; delete d.addImages;
        const old = Array.isArray(r.images) ? r.images : [];
        if (old.length + add.length > MAX_IMAGES) return no('แนบรูปได้ไม่เกิน ' + MAX_IMAGES + ' รูป');
        const more = add.map((im, i) => {
          const fid = 'img-' + r.id + '-' + (old.length + i + 1) + '-' + Date.now();
          store.set('nah_demo_' + fid, 'data:' + im.mime + ';base64,' + im.data);
          return { id: fid, name: r.id + '_' + (old.length + i + 1) + '.jpg' };
        });
        Object.assign(r, d, { relatedProgram: (d.relatedProgram || []).join(', '), images: old.concat(more), updatedAt: nowIso(), updatedBy: me.displayName });
        store.set('nah_demo_reports', list);
        return ok({ message: 'บันทึกการแก้ไขแล้ว', data: r });
      }
      case 'createMonthSheet': {
        const e = needAdmin(); if (e) return e;
        const n = demoDb.reports().filter(x => String(x.date).slice(0, 7) === req.ym).length;
        return ok({ data: { sheetName: req.ym + ' (สาธิต)', count: n, url: '#' } });
      }
      case 'deleteReport': {
        const e = needAdmin(); if (e) return e;
        store.set('nah_demo_reports', demoDb.reports().filter(x => x.id !== req.id));
        return ok({ message: 'ลบรายงานแล้ว' });
      }
      case 'listUsers': {
        const e = needAdmin(); if (e) return e;
        return ok({ data: demoDb.users().map(u => ({ username: u.username, role: u.role, status: u.status, displayName: u.displayName })) });
      }
      case 'saveUser': {
        const e = needAdmin(); if (e) return e;
        const d = req.user, list = demoDb.users();
        if (!/^[A-Za-z0-9_.-]{3,30}$/.test(d.username || '')) return no('ชื่อผู้ใช้ต้องเป็นตัวอักษรอังกฤษ/ตัวเลข 3-30 ตัว (ใช้ _ . - ได้)');
        if (!d.displayName) return no('กรุณากรอกชื่อที่แสดง');
        const f = list.find(x => x.username.toLowerCase() === d.username.toLowerCase());
        if (d.isNew) {
          if (f) return no('มีชื่อผู้ใช้นี้อยู่แล้ว');
          if ((d.password || '').length < 6) return no('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
          list.push({ username: d.username, password: d.password, role: d.role, status: d.status, displayName: d.displayName });
        } else {
          if (!f) return no('ไม่พบผู้ใช้นี้');
          if (f.username === me.username && (d.role !== 'admin' || d.status !== 'active')) return no('ไม่สามารถลดสิทธิ์หรือระงับบัญชีของตัวเองได้');
          if (d.password && d.password.length < 6) return no('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
          Object.assign(f, { role: d.role, status: d.status, displayName: d.displayName });
          if (d.password) f.password = d.password;
        }
        store.set('nah_demo_users', list);
        return ok({ message: d.isNew ? 'เพิ่มผู้ใช้เรียบร้อย' : 'บันทึกข้อมูลผู้ใช้แล้ว' });
      }
      case 'deleteUser': {
        const e = needAdmin(); if (e) return e;
        if (req.username === me.username) return no('ไม่สามารถลบบัญชีของตัวเองได้');
        store.set('nah_demo_users', demoDb.users().filter(x => x.username !== req.username));
        return ok({ message: 'ลบผู้ใช้แล้ว' });
      }
      case 'resetData': {
        const e = needAdmin(); if (e) return e;
        if (req.confirm !== 'RESET CONFIRM') return no('คำยืนยันไม่ถูกต้อง');
        store.set('nah_demo_reports', []);
        return ok({ message: 'ลบรายการความเสี่ยงทั้งหมดแล้ว' });
      }
      default: return no('ไม่รู้จักคำสั่ง: ' + req.action);
    }
  }

  /* ---------------- Vue app ---------------- */
  Vue.createApp({
    data() {
      return {
        demo: DEMO, user: null, token: '', tab: 'dashboard',
        login: { username: '', password: '', show: false, error: '' },
        busy: { done: '', triage: false, img: false, login: false, save: false, load: false, user: false, reset: false, status: false, edit: false, month: false },
        now: Date.now(),
        dashMonth: '',
        triage: { id: '', data: { programs: [] }, error: '' },
        reporterAll: false,
        edit: { open: false, data: { programs: [] }, newImages: [], error: '' },
        month: { ym: '', overwrite: false, result: null },
        reports: [], users: [],
        f: { q: '', status: '', program: '', sev: '', clinical: '', support: '', kw: '', unit: '' },
        kwMonth: '',
        form: blankForm(), errors: {},
        detail: null, detailStatus: '', detailImages: [], lightbox: '', dragOver: false,
        userModal: { open: false, isNew: true, data: {} }, userErr: '',
        confirm: { open: false, title: '', message: '', okText: 'ยืนยัน', danger: false, resolve: null },
        resetText: '', toasts: [], toastSeq: 0, today: ymd(new Date()),
        STATUS, PROGRAMS, CLINICAL, SUPPORT, UNITS, FIX_STATUS, MAX_IMAGES, MAX_IMAGE_MB, CFG_TITLES: CFG.SUBJECT_TITLES || {}
      };
    },

    computed: {
      todayText() {
        return new Date(this.now).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      },
      isAdmin() { return !!this.user && this.user.role === 'admin'; },
      initial() { return this.user ? (this.user.displayName || '?').trim().charAt(0).toUpperCase() : ''; },
      tabs() {
        const t = [
          { id: 'dashboard', label: 'Dashboard', icon: 'fas fa-chart-pie' },
          { id: 'new', label: 'รายงานใหม่', icon: 'fas fa-file-circle-plus' },
          { id: 'list', label: 'รายการ', icon: 'fas fa-list-ul' }
        ];
        if (this.isAdmin) t.push({ id: 'triage', label: 'จัดหมวด', icon: 'fas fa-list-check', badge: this.queue.length });
        if (this.isAdmin) t.push({ id: 'users', label: 'ผู้ใช้', icon: 'fas fa-users' }, { id: 'month', label: 'เริ่มเดือนใหม่', icon: 'fas fa-calendar-plus' }, { id: 'reset', label: 'Reset', icon: 'fas fa-trash-can' });
        return t;
      },
      stats() {
        const r = this.reports, c = s => r.filter(x => x.status === s).length;
        const done = c(STATUS[2]);
        return {
          total: r.length, done, progress: c(STATUS[1]), pending: c(STATUS[0]),
          highPending: r.filter(x => x.status === STATUS[0] && this.sevOf(x) === 'high').length,
          donePct: r.length ? Math.round(done * 100 / r.length) : 0
        };
      },
      matrix() {
        const map = {}, cols = CLINICAL.map(() => 0);
        const keys = PROGRAMS.slice();
        this.reports.forEach(r => {
          const i = CLINICAL.findIndex(c => c.v === r.clinicalLevel);
          if (i < 0) return;
          cols[i]++;
          const ps = progList(r);
          (ps.length ? ps : ['']).forEach(p => {
            if (p && keys.indexOf(p) < 0) keys.push(p);
            (map[p] = map[p] || CLINICAL.map(() => 0))[i]++;
          });
        });
        if (map['']) keys.push('');
        const rows = keys.map(p => {
          const cells = map[p] || CLINICAL.map(() => 0);
          return { program: p, label: p || 'ไม่ระบุโปรแกรม', cells, total: cells.reduce((a, b) => a + b, 0) };
        });
        const max = Math.max(1, ...rows.map(r => Math.max(...r.cells)));
        return { rows, cols, max };
      },
      subjectOptions() {
        const set = {}; CFG.SUBJECT_SUGGESTIONS.forEach(x => { set[x] = 1; });
        this.reports.forEach(r => { if (r.subject) set[r.subject] = 1; });
        const titles = CFG.SUBJECT_TITLES || {};
        return Object.keys(set).slice(0, 200).map(v => ({ v: v, t: titles[v] || '' }));
      },
      supportCounts() {
        const o = {}; SUPPORT.forEach(s => { o[s.v] = this.reports.filter(r => r.supportLevel === s.v).length; }); return o;
      },
      recent() { return this.reports.slice(0, 5); },
      /* ---- สถิติผู้รายงานประจำเดือน ---- */
      monthOptions() {
        const set = {};
        set[this.today.slice(0, 7)] = 1;
        this.reports.forEach(r => { const m = String(r.date || '').slice(0, 7); if (/^\d{4}-\d{2}$/.test(m)) set[m] = 1; });
        return Object.keys(set).sort().reverse().map(v => ({ v: v, t: this.monthLabel(v) }));
      },
      reporterMonth() { return this.dashMonth || (this.monthOptions[0] && this.monthOptions[0].v) || this.today.slice(0, 7); },
      queue() { return this.reports.filter(r => !String(r.subject || '').trim()).sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id))); },
      triageSuggest() {
        const t = (this.triage.data.detail || '') + ' ' + (this.triage.data.initialFix || '');
        const rules = [
          ['CPL202', /hemolysis|hemolyse|clot|ปริมาตร|ไม่มีสิ่งส่งตรวจ|หลอดผิด/i],
          ['CPP101', /สติ(ก)?เกอร์|ฉลาก|สลับ|ผิดคน|ไม่มีชื่อ/i],
          ['CPP203', /order|ออเดอร์|ใบนัด|ไม่ได้คีย์|ไม่มีการสั่ง/i],
          ['CPI204', /ปิดฝา|biohazard|ปนเปื้อน|เลอะ|กระสวย|ถุง/i],
          ['GPE206', /ไฟดับ|ไฟตก|ไฟกระพริบ|น้ำไม่ไหล|UPS/i],
          ['CPL201', /ผลตรวจผิด|ผลผิด|เครื่อง.*(เสีย|ใช้ไม่ได้)/i]
        ];
        const titles = CFG.SUBJECT_TITLES || {};
        return rules.filter(r => r[1].test(t)).slice(0, 3).map(r => ({ v: r[0], t: titles[r[0]] || '' }));
      },
      riskTypeStats() {
        const ym = this.kwMonth;
        const list = this.reports.filter(r => !ym || String(r.date || '').slice(0, 7) === ym);
        const uOf = r => String(r.responsiblePerson || '').trim() || '-';
        const cnt = {};
        list.forEach(r => { const u = uOf(r); cnt[u] = (cnt[u] || 0) + 1; });
        const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, 5);
        const units = Object.keys(cnt).length > top.length ? top.concat(['อื่นๆ']) : top;
        const rows = {};
        RISK_TYPES.concat([{ id: 'other', label: 'อื่นๆ / ไม่ตรงคำสำคัญ' }]).forEach(t => { rows[t.id] = { id: t.id, label: t.label, count: 0, cells: units.map(() => 0) }; });
        const unitTot = units.map(() => 0);
        list.forEach(r => {
          let ci = top.indexOf(uOf(r)); if (ci < 0) ci = units.length - 1;
          unitTot[ci]++;
          typesOf(r).forEach(id => { rows[id].count++; rows[id].cells[ci]++; });
        });
        const out = Object.keys(rows).map(k => rows[k]).filter(x => x.count > 0)
          .sort((a, b) => (a.id === 'other') - (b.id === 'other') || b.count - a.count);
        out.forEach(x => { x.pct = list.length ? (x.count * 100 / list.length).toFixed(0) : '0'; });
        let max = 1; out.forEach(x => x.cells.forEach(n => { if (n > max) max = n; }));
        return { total: list.length, units: units, rows: out, unitTot: unitTot, max: max };
      },
      reporterShown() { const l = this.reporterStats.list; return this.reporterAll ? l : l.slice(0, 8); },
      reporterStats() {
        const ym = this.reporterMonth, map = {};
        let total = 0;
        this.reports.forEach(r => {
          if (String(r.date || '').slice(0, 7) !== ym) return;
          const name = String(r.reporterName || '').trim() || '(ไม่ระบุชื่อ)';
          map[name] = (map[name] || 0) + 1; total++;
        });
        const list = Object.keys(map).map(n => ({ name: n, count: map[n] }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'th'));
        const max = list.length ? list[0].count : 0;
        list.forEach((x, i) => { x.rank = i + 1; x.pct = total ? (x.count * 100 / total).toFixed(1) : '0.0'; x.bar = max ? Math.round(x.count * 100 / max) : 0; });
        return { total: total, reporters: list.length, list: list, top: list[0] || null };
      },
      hasFilter() { return Object.keys(this.f).some(k => this.f[k]); },
      filtered() {
        const f = this.f, q = f.q.toLowerCase();
        return this.reports.filter(r =>
          (!f.status || r.status === f.status) &&
          (!f.program || progList(r).indexOf(f.program) >= 0) &&
          (!f.sev || this.sevOf(r) === f.sev) &&
          (!f.clinical || r.clinicalLevel === f.clinical) &&
          (!f.support || r.supportLevel === f.support) &&
          (!f.kw || typesOf(r).indexOf(f.kw) >= 0) &&
          (!f.unit || (String(r.responsiblePerson || '').trim() || '-') === f.unit) &&
          (!q || [r.id, r.subject, r.hn, r.detail, r.reporterName, r.riskCode, r.responsiblePerson].join(' ').toLowerCase().indexOf(q) >= 0)
        );
      }
    },

    methods: {
      /* ---- display helpers ---- */
      reporterInitial(n) { return String(n || '?').replace(/^[(\s]+/, '').charAt(0) || '?'; },
      monthLabel(ym) {
        const M = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
        return M[+ym.slice(5, 7) - 1] + ' ' + (+ym.slice(0, 4) + 543);
      },
      progText(r) { return progList(r).join(', ') || '-'; },
      fmtSize,
      sevOf(r) { return levelOf(r.clinicalLevel, r.supportLevel); },
      sevLabel(s) { return SEV_LABEL[s] || SEV_LABEL.none; },
      zoneOf(c) { const i = 'ABCDEFGHI'.indexOf(c); return i >= 4 ? 'z-high' : i >= 2 ? 'z-mid' : 'z-low'; },
      alpha(n) { return n ? (0.4 + 0.6 * n / this.matrix.max).toFixed(2) : 0; },
      pct(n) { return this.stats.total ? (n * 100 / this.stats.total).toFixed(1) : 0; },
      statusIdx(s) { const i = STATUS.indexOf(s); return i < 0 ? 0 : i; },
      statusIcon(s) { return ['fas fa-hourglass-half', 'fas fa-gears', 'fas fa-circle-check'][this.statusIdx(s)]; },
      fmtDate(s) {
        if (!s) return '-';
        const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return s;
        return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
      },
      fmtDateTime(s) {
        const m = String(s || '').match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
        return m ? this.fmtDate(m[1]) + ' ' + m[2] + ' น.' : (s || '-');
      },
      toast(text, type) {
        const id = ++this.toastSeq;
        this.toasts.push({ id, text, type: type || 'ok' });
        setTimeout(() => { this.toasts = this.toasts.filter(t => t.id !== id); }, type === 'err' ? 6000 : 3500);
      },
      ask(o) {
        return new Promise(resolve => { this.confirm = Object.assign({ open: true, okText: 'ยืนยัน', danger: false, resolve }, o); });
      },
      answer(v) { const r = this.confirm.resolve; this.confirm.open = false; if (r) r(v); },

      /* ---- API ---- */
      async api(action, payload) {
        const body = Object.assign({ action, token: this.token }, payload || {});
        let res;
        if (DEMO) {
          await new Promise(r => setTimeout(r, 180));
          res = demoApi(body, this.user);
        } else {
          try {
            const r = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' });
            res = await r.json();
          } catch (e) {
            res = { success: false, message: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต และ API_URL ใน config.js (ต้อง Deploy แบบ Anyone)' };
          }
        }
        if (res && res.code === 'AUTH' && this.user) this.logout(res.message);
        return res;
      },

      /* ---- session ---- */
      saveSession(exp) { store.set('nah_session', { token: this.token, user: this.user, exp }); },
      async doLogin() {
        this.login.error = '';
        if (!this.login.username || !this.login.password) { this.login.error = 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน'; return; }
        this.busy.login = true;
        const res = await this.api('login', { username: this.login.username, password: this.login.password });
        this.busy.login = false;
        if (!res.success) { this.login.error = res.message; return; }
        this.token = res.token; this.user = res.user;
        this.saveSession(Date.now() + CFG.SESSION_HOURS * 3600 * 1000);
        this.login = { username: '', password: '', show: false, error: '' };
        this.tab = 'dashboard';
        this.resetForm();
        this.refresh();
      },
      logout(msg) {
        const t = this.token;
        store.del('nah_session');
        this.user = null; this.token = '';
        if (t && !DEMO) fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify({ action: 'logout', token: t }) }).catch(() => {}); this.reports = []; this.users = []; this.detail = null; this.edit.open = false; this.month.result = null;
        this.resetForm(); this.resetText = ''; this.clearFilters();
        if (typeof msg === 'string' && msg) this.login.error = msg;
      },

      /* ---- data ---- */
      async refresh() {
        await this.loadReports();
        if (this.isAdmin && this.tab === 'users') this.loadUsers();
      },
      async loadReports() {
        this.busy.load = true;
        const res = await this.api('listReports');
        this.busy.load = false;
        if (res.success) this.reports = (res.data || []).map(norm);
        else if (res.code !== 'AUTH') this.toast(res.message, 'err');
      },
      async loadUsers() {
        this.busy.load = true;
        const res = await this.api('listUsers');
        this.busy.load = false;
        if (res.success) this.users = res.data || [];
        else if (res.code !== 'AUTH') this.toast(res.message, 'err');
      },
      setTab(id) {
        this.tab = id;
        if (id === 'users') this.loadUsers();
        if (id === 'triage' && !this.triageCurrent() && this.queue.length) this.pickTriage(this.queue[0]);
        window.scrollTo({ top: 0 });
      },
      goList(filters) {
        this.f = Object.assign({ q: '', status: '', program: '', sev: '', clinical: '', support: '', kw: '', unit: '' }, filters);
        this.setTab('list');
      },
      clearFilters() { this.f = { q: '', status: '', program: '', sev: '', clinical: '', support: '', kw: '', unit: '' }; },
      kwLabel(id) { const t = RISK_TYPES.find(x => x.id === id); return t ? t.label : 'อื่นๆ'; },

      /* ---- reports ---- */
      resetForm() { this.form = blankForm(this.user ? this.user.displayName : ''); this.errors = {}; },
      toggleProgram(p) {
        const i = this.form.programs.indexOf(p);
        if (i >= 0) this.form.programs.splice(i, 1); else this.form.programs.push(p);
      },
      /* ---- คิวจัดหมวด (admin) ---- */
      pickTriage(r) {
        this.triage = { id: r.id, error: '', data: Object.assign({}, r, { hn: r.hn || '', programs: progList(r), fixStatus: r.fixStatus || FIX_STATUS[0], status: r.status || STATUS[0] }) };
      },
      triageCurrent() { return this.queue.find(x => x.id === this.triage.id) || null; },
      triageToggleProgram(p) {
        const a = this.triage.data.programs, i = a.indexOf(p);
        if (i >= 0) a.splice(i, 1); else a.push(p);
      },
      triageSet(k, v) { this.triage.data[k] = this.triage.data[k] === v ? '' : v; },
      triageNextAfter(id) {
        const q = this.queue, i = q.findIndex(x => x.id === id);
        return q[i + 1] || q.find(x => x.id !== id) || null;
      },
      triageSkip() { const n = this.triageNextAfter(this.triage.id); if (n) this.pickTriage(n); },
      async saveTriage() {
        const d = this.triage.data;
        if (!String(d.subject || '').trim()) { this.triage.error = 'เลือกหรือพิมพ์ "รหัส : เรื่อง" ก่อนบันทึก'; return; }
        this.triage.error = '';
        const next = this.triageNextAfter(d.id);
        this.busy.triage = true;
        const res = await this.api('updateReport', { id: d.id, report: {
          date: d.date, subject: d.subject, hn: d.hn || '', detail: d.detail,
          clinicalLevel: d.clinicalLevel || '', supportLevel: d.supportLevel || '', relatedProgram: d.programs.slice(),
          fixStatus: d.fixStatus, status: d.status, result: d.result || '',
          responsiblePerson: d.responsiblePerson || '', initialFix: d.initialFix || '',
          fixPlan: d.fixPlan || '', reporterName: d.reporterName } });
        this.busy.triage = false;
        if (!res.success) { if (res.code !== 'AUTH') this.triage.error = res.message; return; }
        this.toast('จัดหมวดแล้ว: ' + d.id);
        await this.loadReports();
        if (next && this.queue.find(x => x.id === next.id)) this.pickTriage(next); else this.triage = { id: '', data: { programs: [] }, error: '' };
      },

      /* ---- edit (admin) ---- */
      openEdit(r) {
        this.edit = {
          open: true, error: '', newImages: [],
          data: Object.assign({}, r, { hn: r.hn || '', programs: progList(r), fixStatus: r.fixStatus || FIX_STATUS[0], status: r.status || STATUS[0] })
        };
        this.detail = null;
      },
      closeEdit() { this.edit.open = false; },
      onPickEdit(e) { const fs = Array.from(e.target.files || []); e.target.value = ''; this.addFiles(fs, this.edit.newImages); },
      onDropEdit(e) { this.dragOver = false; this.addFiles(Array.from((e.dataTransfer && e.dataTransfer.files) || []), this.edit.newImages); },
      removeEditImage(i) { this.edit.newImages.splice(i, 1); },
      toggleEditProgram(p) {
        const a = this.edit.data.programs, i = a.indexOf(p);
        if (i >= 0) a.splice(i, 1); else a.push(p);
      },
      async saveEdit() {
        const d = this.edit.data;
        if (!d.date) { this.edit.error = 'กรุณาเลือกวันที่เกิดเหตุ'; return; }
        if (!d.detail) { this.edit.error = 'กรุณากรอกรายละเอียด'; return; }
        if (!d.reporterName) { this.edit.error = 'กรุณากรอกชื่อผู้รายงาน'; return; }
        this.edit.error = '';
        this.busy.edit = true;
        const res = await this.api('updateReport', { id: d.id, report: {
          date: d.date, subject: d.subject || '', hn: d.hn || '', detail: d.detail,
          clinicalLevel: d.clinicalLevel || '', supportLevel: d.supportLevel || '', relatedProgram: d.programs.slice(),
          fixStatus: d.fixStatus, status: d.status, result: d.result || '',
          responsiblePerson: d.responsiblePerson || '', initialFix: d.initialFix || '',
          fixPlan: d.fixPlan || '', reporterName: d.reporterName,
          addImages: this.edit.newImages.map(im => ({ name: im.name, mime: 'image/jpeg', data: im.url.split(',')[1] })) } });
        this.busy.edit = false;
        if (!res.success) { if (res.code !== 'AUTH') this.edit.error = res.message; return; }
        this.edit.open = false;
        this.toast(res.message);
        await this.loadReports();
      },

      /* ---- month sheet (admin) ---- */
      async startMonth() {
        if (!this.month.ym) return;
        if (this.month.overwrite) {
          const yes = await this.ask({ title: 'สร้างทับชีตเดิม', message: 'ชีตของเดือนนี้จะถูกลบและสร้างใหม่ ต้องการดำเนินการต่อหรือไม่?', okText: 'สร้างทับ', danger: true });
          if (!yes) return;
        }
        this.busy.month = true; this.month.result = null;
        const res = await this.api('createMonthSheet', { ym: this.month.ym, overwrite: this.month.overwrite });
        this.busy.month = false;
        if (!res.success) { if (res.code !== 'AUTH') this.toast(res.message, 'err'); return; }
        this.month.result = res.data;
        this.toast('สร้างชีตเดือนใหม่แล้ว');
      },

      onPick(e) { const fs = Array.from(e.target.files || []); e.target.value = ''; this.addFiles(fs); },
      onDrop(e) { this.dragOver = false; this.addFiles(Array.from((e.dataTransfer && e.dataTransfer.files) || [])); },
      async addFiles(files, target) {
        if (!files.length) return;
        const list = target || this.form.images;
        const base = target ? ((this.edit.data.images || []).length) : 0;
        this.busy.img = true;
        for (const f of files) {
          if (base + list.length >= MAX_IMAGES) { this.toast('แนบรูปได้ไม่เกิน ' + MAX_IMAGES + ' รูป', 'err'); break; }
          if (!/^image\//.test(f.type)) { this.toast('"' + f.name + '" ไม่ใช่ไฟล์รูปภาพ', 'err'); continue; }
          if (f.size > MAX_IMAGE_MB * 1048576) { this.toast('"' + f.name + '" ใหญ่เกิน ' + MAX_IMAGE_MB + ' MB', 'err'); continue; }
          try {
            const url = await compressImage(f);
            list.push({ name: f.name, size: f.size, url });
          } catch (e) { this.toast('เปิดไฟล์ "' + f.name + '" ไม่ได้ (ไม่รองรับรูปแบบนี้)', 'err'); }
        }
        this.busy.img = false;
      },
      removeImage(i) { this.form.images.splice(i, 1); },
      validate() {
        const e = {}, f = this.form;
        if (!f.date) e.date = 'กรุณาเลือกวันที่เกิดเหตุ';
        else if (f.date > this.today) e.date = 'วันที่เกิดเหตุต้องไม่เป็นวันในอนาคต';
        if (!f.detail) e.detail = 'กรุณากรอกรายละเอียดความเสี่ยง/อุบัติการณ์';
        if (!f.reporterName) e.reporterName = 'กรุณากรอกชื่อ-สกุล ผู้รายงาน';
        this.errors = e;
        return !Object.keys(e).length;
      },
      async saveReport() {
        this.today = ymd(new Date());
        if (!this.validate()) { this.toast('กรุณากรอกข้อมูลที่มีเครื่องหมาย * ให้ครบถ้วน', 'err'); return; }
        this.busy.save = true;
        const fm = this.form;
        const report = Object.assign(clone(Object.assign({}, fm, { images: [] })), {
          relatedProgram: [],
          images: fm.images.map(im => ({ name: im.name, mime: 'image/jpeg', data: im.url.split(',')[1] }))
        });
        const res = await this.api('saveReport', { report });
        this.busy.save = false;
        if (!res.success) { if (res.code !== 'AUTH') this.toast(res.message, 'err'); return; }
        this.toast(res.message);
        this.resetForm();
        await this.loadReports();
        this.clearFilters();
        this.setTab('list');
      },
      async openDetail(r) {
        this.detail = r; this.detailStatus = r.status; this.detailImages = [];
        for (const im of (r.images || [])) {
          const slot = { id: im.id, name: im.name, url: '', loading: true };
          this.detailImages.push(slot);
          const res = await this.api('getImage', { reportId: r.id, fileId: im.id });
          if (this.detail !== r) return;
          slot.loading = false;
          if (res.success) slot.url = res.dataUrl;
        }
      },
      async updateStatus() {
        const d = this.detail;
        this.busy.status = true;
        const res = await this.api('updateStatus', { id: d.id, status: this.detailStatus });
        this.busy.status = false;
        if (!res.success) { if (res.code !== 'AUTH') this.toast(res.message, 'err'); return; }
        Object.assign(d, res.data);
        this.toast('อัปเดตสถานะเป็น "' + d.status + '" แล้ว');
      },
      async quickDone(r) {
        const yes = await this.ask({ title: 'ทำเครื่องหมายเสร็จสิ้น', message: 'เปลี่ยนสถานะรายงาน ' + r.id + ' เป็น "เสร็จสิ้น" ใช่หรือไม่?', okText: 'เสร็จสิ้น', danger: false });
        if (!yes) return;
        this.busy.done = r.id;
        const res = await this.api('updateStatus', { id: r.id, status: 'เสร็จสิ้น' });
        this.busy.done = '';
        if (!res.success) { if (res.code !== 'AUTH') this.toast(res.message, 'err'); return; }
        Object.assign(r, res.data);
        if (this.detail && this.detail.id === r.id) this.detailStatus = r.status;
        this.toast(r.id + ' เสร็จสิ้นแล้ว');
      },
      async removeReport(r) {
        const yes = await this.ask({ title: 'ลบรายงาน', message: 'ต้องการลบรายงาน ' + r.id + ' ใช่หรือไม่? การลบไม่สามารถย้อนกลับได้', okText: 'ลบรายงาน', danger: true });
        if (!yes) return;
        const res = await this.api('deleteReport', { id: r.id });
        if (!res.success) { if (res.code !== 'AUTH') this.toast(res.message, 'err'); return; }
        this.detail = null;
        this.reports = this.reports.filter(x => x.id !== r.id);
        this.toast(res.message);
      },
      exportCsv() {
        const cols = [
          ['id', 'รหัสรายงาน'], ['date', 'วันที่เกิดเหตุ'], ['subject', 'เรื่อง'], ['hn', 'HN'], ['detail', 'รายละเอียด'],
          ['clinicalLevel', 'ระดับคลินิก'], ['supportLevel', 'ระดับสนับสนุน'], ['relatedProgram', 'โปรแกรม'],
          ['fixStatus', 'สถานะการแก้ไข'], ['result', 'ผลลัพธ์'],
          ['initialFix', 'การแก้ไขเบื้องต้น'], ['fixPlan', 'แผนแก้ไข'], ['responsiblePerson', 'ผู้รับผิดชอบหน่วยงาน'],
          ['reporterName', 'ผู้รายงาน'], ['status', 'สถานะ'], ['createdAt', 'บันทึกเมื่อ']
        ];
        const esc = v => {
          let s = String(v == null ? '' : v);
          if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;           // กัน formula injection ใน Excel
          return '"' + s.replace(/"/g, '""') + '"';
        };
        const lines = [cols.map(c => esc(c[1])).join(',')]
          .concat(this.filtered.map(r => cols.map(c => esc(r[c[0]])).join(',')));
        const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'nah-risk-' + ymd(new Date()).replace(/-/g, '') + '.csv';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        this.toast('ส่งออก ' + this.filtered.length + ' รายการแล้ว');
      },

      /* ---- users ---- */
      openUser(u) {
        this.userErr = '';
        this.userModal = u
          ? { open: true, isNew: false, data: { username: u.username, displayName: u.displayName, role: u.role, status: u.status, password: '' } }
          : { open: true, isNew: true, data: { username: '', displayName: '', role: 'user', status: 'active', password: '' } };
      },
      async saveUser() {
        this.userErr = '';
        this.busy.user = true;
        const res = await this.api('saveUser', { user: Object.assign({ isNew: this.userModal.isNew }, this.userModal.data) });
        this.busy.user = false;
        if (!res.success) { this.userErr = res.message; return; }
        this.userModal.open = false;
        this.toast(res.message);
        this.loadUsers();
      },
      async removeUser(u) {
        const yes = await this.ask({ title: 'ลบผู้ใช้', message: 'ต้องการลบผู้ใช้ "' + u.username + '" ใช่หรือไม่?', okText: 'ลบผู้ใช้', danger: true });
        if (!yes) return;
        const res = await this.api('deleteUser', { username: u.username });
        if (!res.success) { if (res.code !== 'AUTH') this.toast(res.message, 'err'); return; }
        this.toast(res.message);
        this.loadUsers();
      },

      /* ---- reset ---- */
      async doReset() {
        if (this.resetText !== 'RESET CONFIRM') { this.toast('กรุณาพิมพ์ยืนยันให้ถูกต้อง', 'err'); return; }
        const yes = await this.ask({ title: 'ยืนยันการ Reset', message: 'ลบรายการความเสี่ยงทั้งหมดถาวร ต้องการดำเนินการต่อหรือไม่?', okText: 'ลบทั้งหมด', danger: true });
        if (!yes) return;
        this.busy.reset = true;
        const res = await this.api('resetData', { confirm: this.resetText });
        this.busy.reset = false;
        if (!res.success) { if (res.code !== 'AUTH') this.toast(res.message, 'err'); return; }
        this.resetText = '';
        this.reports = [];
        this.toast(res.message);
      }
    },

    mounted() {
      this._clock = setInterval(() => { this.now = Date.now(); }, 60000);
      const nm = new Date(); nm.setDate(1); nm.setMonth(nm.getMonth() + 1);
      this.month.ym = nm.getFullYear() + '-' + pad(nm.getMonth() + 1);
      const s = store.get('nah_session');
      if (s && s.token && s.user && s.exp > Date.now()) {
        this.token = s.token; this.user = s.user;
        this.resetForm();
        this.refresh();
      } else if (s) {
        store.del('nah_session');
      }
      document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (this.lightbox) this.lightbox = '';
        else if (this.confirm.open) this.answer(false);
        else if (this.edit.open) this.edit.open = false;
        else if (this.userModal.open) this.userModal.open = false;
        else if (this.detail) this.detail = null;
      });
    }
  }).mount('#app');
})();
