(() => {
  const STORAGE_KEY = "leader_schedule_web_v1";
  const DEFAULT_NAMES = [
    "周健",
    "雷科",
    "曹波",
    "游忠源",
    "唐毅",
    "梁龙",
    "董勇",
    "李坦",
    "杨亮",
    "侯向东"
  ];

  const state = {
    date: todayStr(),
    leaders: emptyLeaders(),
    activeIndex: 0,
    dayTab: "today",
    generating: false
  };

  let modalResolver = null;

  const el = {
    dateLabel: document.getElementById("dateLabel"),
    dateInput: document.getElementById("dateInput"),
    filledText: document.getElementById("filledText"),
    progressTip: document.getElementById("progressTip"),
    progressBar: document.getElementById("progressBar"),
    people: document.getElementById("people"),
    nameInput: document.getElementById("nameInput"),
    tabToday: document.getElementById("tabToday"),
    tabYesterday: document.getElementById("tabYesterday"),
    fieldsToday: document.getElementById("fieldsToday"),
    fieldsYesterday: document.getElementById("fieldsYesterday"),
    today_am: document.getElementById("today_am"),
    today_pm: document.getElementById("today_pm"),
    yesterday_am: document.getElementById("yesterday_am"),
    yesterday_pm: document.getElementById("yesterday_pm"),
    btnCopyY2T: document.getElementById("btnCopyY2T"),
    btnNextUnfilled: document.getElementById("btnNextUnfilled"),
    btnMoveUp: document.getElementById("btnMoveUp"),
    btnMoveDown: document.getElementById("btnMoveDown"),
    btnClear: document.getElementById("btnClear"),
    btnGenerate: document.getElementById("btnGenerate"),
    toast: document.getElementById("toast"),
    modalMask: document.getElementById("modalMask"),
    modalTitle: document.getElementById("modalTitle"),
    modalContent: document.getElementById("modalContent"),
    modalCancel: document.getElementById("modalCancel"),
    modalOk: document.getElementById("modalOk")
  };

  function todayStr() {
    const d = new Date();
    const m = `${d.getMonth() + 1}`.padStart(2, "0");
    const day = `${d.getDate()}`.padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  }

  function dateLabelOf(dateStr) {
    const parts = String(dateStr || "").split("-");
    if (parts.length !== 3) return dateStr;
    return `${Number(parts[1])}月${Number(parts[2])}日`;
  }

  function shortName(name) {
    const n = String(name || "").replace(/\s+/g, "");
    if (!n) return "?";
    return n.slice(-1);
  }

  function isFilled(leader) {
    return Boolean(
      (leader.today_am || "").trim() ||
        (leader.today_pm || "").trim() ||
        (leader.yesterday_am || "").trim() ||
        (leader.yesterday_pm || "").trim()
    );
  }

  function decorate(leader, index) {
    const item = {
      id: `L${index}`,
      name: leader.name || DEFAULT_NAMES[index] || `领导${index + 1}`,
      today_am: leader.today_am || "",
      today_pm: leader.today_pm || "",
      yesterday_am: leader.yesterday_am || "",
      yesterday_pm: leader.yesterday_pm || ""
    };
    item.short = shortName(item.name);
    item.filled = isFilled(item);
    return item;
  }

  function normalizeLeaders(list) {
    const source =
      Array.isArray(list) && list.length === 10
        ? list
        : DEFAULT_NAMES.map((name) => ({ name }));
    return source.slice(0, 10).map((item, index) => decorate(item || {}, index));
  }

  function emptyLeaders(names) {
    const nameList = Array.isArray(names) && names.length === 10 ? names : DEFAULT_NAMES;
    return normalizeLeaders(nameList.map((name) => ({ name })));
  }

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.toast.classList.remove("show"), 1800);
  }

  function confirmModal(title, content) {
    return new Promise((resolve) => {
      modalResolver = resolve;
      el.modalTitle.textContent = title;
      el.modalContent.textContent = content;
      el.modalMask.classList.add("show");
    });
  }

  function closeModal(ok) {
    el.modalMask.classList.remove("show");
    if (modalResolver) {
      const r = modalResolver;
      modalResolver = null;
      r(Boolean(ok));
    }
  }

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          date: state.date,
          activeIndex: state.activeIndex,
          dayTab: state.dayTab,
          leaders: state.leaders.map((l) => ({
            name: l.name,
            today_am: l.today_am,
            today_pm: l.today_pm,
            yesterday_am: l.yesterday_am,
            yesterday_pm: l.yesterday_pm
          }))
        })
      );
    } catch (_) {
      /* ignore */
    }
  }

  function restore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const cached = JSON.parse(raw);
      if (!cached || typeof cached !== "object") return;
      state.leaders = normalizeLeaders(cached.leaders || cached.names);
      state.date = cached.date || todayStr();
      state.activeIndex = Math.min(cached.activeIndex || 0, 9);
      state.dayTab = cached.dayTab === "yesterday" ? "yesterday" : "today";
    } catch (_) {
      /* ignore */
    }
  }

  function current() {
    return state.leaders[state.activeIndex];
  }

  function filledCount() {
    return state.leaders.reduce((n, l) => n + (l.filled ? 1 : 0), 0);
  }

  function renderPeople() {
    el.people.innerHTML = state.leaders
      .map((item, index) => {
        const classes = [
          "person",
          index === state.activeIndex ? "active" : "",
          item.filled ? "filled" : "empty"
        ]
          .filter(Boolean)
          .join(" ");
        return `
          <button type="button" class="${classes}" data-index="${index}">
            <div class="avatar">${item.short}</div>
            <div class="person-name">${item.name}</div>
            ${item.filled ? '<div class="dot"></div>' : ""}
          </button>
        `;
      })
      .join("");
  }

  function renderSheet() {
    const cur = current();
    if (!cur) return;
    el.nameInput.value = cur.name;
    el.today_am.value = cur.today_am;
    el.today_pm.value = cur.today_pm;
    el.yesterday_am.value = cur.yesterday_am;
    el.yesterday_pm.value = cur.yesterday_pm;

    const isToday = state.dayTab === "today";
    el.tabToday.classList.toggle("on", isToday);
    el.tabYesterday.classList.toggle("on", !isToday);
    el.fieldsToday.classList.toggle("hidden", !isToday);
    el.fieldsYesterday.classList.toggle("hidden", isToday);
  }

  function renderProgress() {
    const filled = filledCount();
    const unfilled = state.leaders.length - filled;
    const percent = Math.round((filled / state.leaders.length) * 100);
    el.filledText.textContent = `已填写 ${filled}/${state.leaders.length} 人`;
    el.progressTip.textContent = unfilled ? `还有 ${unfilled} 人未填` : "全部已填";
    el.progressBar.style.width = `${percent}%`;
  }

  function renderAll() {
    el.dateInput.value = state.date;
    el.dateLabel.textContent = dateLabelOf(state.date);
    renderProgress();
    renderPeople();
    renderSheet();
  }

  function applyLeaders(leaders, activeIndex, extra) {
    state.leaders = normalizeLeaders(leaders);
    state.activeIndex = Math.min(Math.max(activeIndex || 0, 0), state.leaders.length - 1);
    if (extra && extra.dayTab) state.dayTab = extra.dayTab;
    if (extra && extra.date) state.date = extra.date;
    persist();
    renderAll();
  }

  function patchLeader(index, patch, extra) {
    const leaders = state.leaders.slice();
    leaders[index] = decorate(Object.assign({}, leaders[index], patch), index);
    applyLeaders(leaders, index, extra);
  }

  function payloadLeaders() {
    return state.leaders.map((l) => ({
      name: l.name,
      today_am: l.today_am,
      today_pm: l.today_pm,
      yesterday_am: l.yesterday_am,
      yesterday_pm: l.yesterday_pm
    }));
  }

  async function validateBeforeGenerate() {
    const emptyName = state.leaders.find((l) => !(l.name || "").trim());
    if (emptyName) throw new Error("存在空姓名，请先补全领导姓名");
    if (filledCount() === 0) {
      const ok = await confirmModal("内容还是空的", "所有人的安排都是空的，仍要生成吗？");
      if (!ok) throw new Error("已取消生成");
    }
  }

  async function generate() {
    if (state.generating) return;
    if (!window.LeaderFill || typeof LeaderFill.fillDocument !== "function") {
      await confirmModal("加载失败", "生成组件未就绪，请刷新页面重试");
      return;
    }

    state.generating = true;
    el.btnGenerate.disabled = true;
    el.btnGenerate.textContent = "生成中…";

    try {
      await validateBeforeGenerate();
      const res = await LeaderFill.fillDocument(payloadLeaders(), state.date);
      const blob = new Blob([res.buffer], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      });
      const filename = res.filename || "工作安排.docx";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast("已开始下载 Word");
    } catch (err) {
      if (!err || err.message === "已取消生成") return;
      await confirmModal("生成失败", err.message || "请稍后重试");
    } finally {
      state.generating = false;
      el.btnGenerate.disabled = false;
      el.btnGenerate.textContent = "生成 Word";
    }
  }

  // events
  el.dateInput.addEventListener("change", () => {
    state.date = el.dateInput.value || todayStr();
    persist();
    renderAll();
  });

  el.people.addEventListener("click", (e) => {
    const btn = e.target.closest(".person");
    if (!btn) return;
    const index = Number(btn.dataset.index);
    if (Number.isNaN(index) || index === state.activeIndex) return;
    state.activeIndex = index;
    persist();
    renderAll();
  });

  el.tabToday.addEventListener("click", () => {
    state.dayTab = "today";
    persist();
    renderSheet();
  });
  el.tabYesterday.addEventListener("click", () => {
    state.dayTab = "yesterday";
    persist();
    renderSheet();
  });

  el.nameInput.addEventListener("change", () => {
    const name = String(el.nameInput.value || "").trim();
    if (!name) {
      toast("姓名不能为空");
      el.nameInput.value = current().name;
      return;
    }
    if (name === current().name) return;
    patchLeader(state.activeIndex, { name });
  });

  ["today_am", "today_pm", "yesterday_am", "yesterday_pm"].forEach((field) => {
    el[field].addEventListener("change", () => {
      const value = el[field].value || "";
      if (value === current()[field]) return;
      patchLeader(state.activeIndex, { [field]: value });
    });
    el[field].addEventListener("blur", () => {
      const value = el[field].value || "";
      if (value === current()[field]) return;
      patchLeader(state.activeIndex, { [field]: value });
    });
  });

  el.btnMoveUp.addEventListener("click", () => {
    const index = state.activeIndex;
    if (index <= 0) return;
    const leaders = state.leaders.slice();
    const tmp = leaders[index - 1];
    leaders[index - 1] = leaders[index];
    leaders[index] = tmp;
    applyLeaders(leaders, index - 1);
  });

  el.btnMoveDown.addEventListener("click", () => {
    const index = state.activeIndex;
    if (index >= state.leaders.length - 1) return;
    const leaders = state.leaders.slice();
    const tmp = leaders[index + 1];
    leaders[index + 1] = leaders[index];
    leaders[index] = tmp;
    applyLeaders(leaders, index + 1);
  });

  el.btnCopyY2T.addEventListener("click", async () => {
    const cur = current();
    const hasYesterday =
      (cur.yesterday_am || "").trim() || (cur.yesterday_pm || "").trim();
    if (!hasYesterday) {
      toast("昨日还是空的");
      return;
    }
    const ok = await confirmModal(
      "把昨日带到今日？",
      `将覆盖「${cur.name}」的今日上午/下午`
    );
    if (!ok) return;
    patchLeader(
      state.activeIndex,
      {
        today_am: cur.yesterday_am || "",
        today_pm: cur.yesterday_pm || ""
      },
      { dayTab: "today" }
    );
    toast("已复制到今日");
  });

  el.btnNextUnfilled.addEventListener("click", () => {
    const total = state.leaders.length;
    for (let step = 1; step <= total; step++) {
      const idx = (state.activeIndex + step) % total;
      if (!state.leaders[idx].filled) {
        state.activeIndex = idx;
        persist();
        renderAll();
        return;
      }
    }
    toast("都填完了");
  });

  el.btnClear.addEventListener("click", async () => {
    const ok = await confirmModal("清空安排？", "只清空上下午内容，领导姓名会保留");
    if (!ok) return;
    const names = state.leaders.map((l) => l.name);
    applyLeaders(emptyLeaders(names), 0, { dayTab: "today" });
    toast("已清空安排");
  });

  el.btnGenerate.addEventListener("click", generate);
  el.modalCancel.addEventListener("click", () => closeModal(false));
  el.modalOk.addEventListener("click", () => closeModal(true));
  el.modalMask.addEventListener("click", (e) => {
    if (e.target === el.modalMask) closeModal(false);
  });

  restore();
  renderAll();
})();
