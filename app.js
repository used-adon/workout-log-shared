const ACCOUNT_NAME = "魁人";
const API_URL = "/api/data";
const BODYWEIGHT_EXERCISES = new Set(["チンニング"]);
const EFFORT_OPTIONS = [50, 60, 70, 80, 90, 100];
const TARGET_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7];
const COLOR_POOL = ["#d94d4d", "#2f75c9", "#cf9f2e", "#1f6f5b", "#8b5cf6", "#e46f2d", "#0f9f9f", "#8a6f3d"];

const defaultBodies = [
  { id: "chest", label: "胸", color: "#d94d4d", exercises: ["ベンチプレス", "マシンペックフライ"], targetPerWeek: 2 },
  { id: "shoulder", label: "肩", color: "#2f75c9", exercises: ["インクラインサイドレイズ", "リアレイズ"], targetPerWeek: 2 },
  { id: "back", label: "背", color: "#cf9f2e", exercises: ["チンニング", "マシンロー"], targetPerWeek: 2 },
];

const state = {
  selectedDate: toDateKey(new Date()),
  visibleMonth: startOfMonth(new Date()),
  activeBody: "chest",
  data: createDefaultData(),
  isSaving: false,
  hasAppliedInitialSuggestion: false,
  editingRecordId: null,
  activeView: "entry",
};

const els = {
  accountName: document.getElementById("accountName"),
  currentMonth: document.getElementById("currentMonth"),
  calendarGrid: document.getElementById("calendarGrid"),
  calendarDetail: document.getElementById("calendarDetail"),
  entryViewButton: document.getElementById("entryViewButton"),
  trendViewButton: document.getElementById("trendViewButton"),
  editorPanel: document.getElementById("editorPanel"),
  trendPanel: document.getElementById("trendPanel"),
  legend: document.getElementById("legend"),
  bodyTabs: document.getElementById("bodyTabs"),
  bodySettingsList: document.getElementById("bodySettingsList"),
  settingsPanel: document.getElementById("settingsPanel"),
  toggleSettingsButton: document.getElementById("toggleSettingsButton"),
  newBodyInput: document.getElementById("newBodyInput"),
  newBodyTarget: document.getElementById("newBodyTarget"),
  addBodyButton: document.getElementById("addBodyButton"),
  selectedDateTitle: document.getElementById("selectedDateTitle"),
  exerciseSelect: document.getElementById("exerciseSelect"),
  setsInput: document.getElementById("setsInput"),
  decreaseSetsButton: document.getElementById("decreaseSetsButton"),
  increaseSetsButton: document.getElementById("increaseSetsButton"),
  setNotesList: document.getElementById("setNotesList"),
  recommendationNote: document.getElementById("recommendationNote"),
  entryForm: document.getElementById("entryForm"),
  editActions: document.getElementById("editActions"),
  cancelEditButton: document.getElementById("cancelEditButton"),
  submitButton: document.querySelector("#entryForm .primary-button"),
  recentList: document.getElementById("recentList"),
  trendTitle: document.getElementById("trendTitle"),
  trendChart: document.getElementById("trendChart"),
  trendTable: document.getElementById("trendTable"),
};

let isSettingsOpen = false;
let isCalendarDetailOpen = false;

document.getElementById("prevMonth").addEventListener("click", () => {
  state.visibleMonth = addMonths(state.visibleMonth, -1);
  render();
});

document.getElementById("nextMonth").addEventListener("click", () => {
  state.visibleMonth = addMonths(state.visibleMonth, 1);
  render();
});

document.getElementById("todayButton").addEventListener("click", () => {
  state.selectedDate = toDateKey(new Date());
  state.visibleMonth = startOfMonth(new Date());
  render();
  applySuggestedEntry();
});

els.exerciseSelect.addEventListener("change", () => renderSetNoteControls());
els.setsInput.addEventListener("input", () => renderSetNoteControls());
els.decreaseSetsButton.addEventListener("click", () => changeSetCount(-1));
els.increaseSetsButton.addEventListener("click", () => changeSetCount(1));

els.entryViewButton.addEventListener("click", () => switchView("entry"));
els.trendViewButton.addEventListener("click", () => switchView("trend"));

els.cancelEditButton.addEventListener("click", () => {
  clearEditMode();
  clearForm();
  applySuggestedEntry();
});

els.addBodyButton.addEventListener("click", async () => {
  const label = els.newBodyInput.value.trim();
  if (!label) return;

  const body = {
    id: createBodyId(label),
    label,
    color: COLOR_POOL[state.data.bodyParts.length % COLOR_POOL.length],
    exercises: [],
    targetPerWeek: Number(els.newBodyTarget.value),
  };

  state.data.bodyParts.push(body);
  state.activeBody = body.id;
  els.newBodyInput.value = "";
  await saveData();
  render();
});

els.toggleSettingsButton.addEventListener("click", () => {
  isSettingsOpen = !isSettingsOpen;
  els.settingsPanel.classList.toggle("hidden", !isSettingsOpen);
  els.toggleSettingsButton.textContent = isSettingsOpen ? "部位の編集を閉じる" : "部位の編集";
});

els.entryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (state.isSaving) return;

  const exercise = els.exerciseSelect.value;
  const sets = Number(els.setsInput.value);
  const setLoads = collectSetLoads();
  const primaryLoad = setLoads.find((set) => Number(set.reps) > 0) ?? setLoads[0];
  const weight = primaryLoad?.weight ?? null;
  const reps = primaryLoad?.reps ?? null;

  if (!exercise || !Number.isFinite(sets) || sets <= 0) return;
  if (!setLoads.every((set) => Number.isFinite(Number(set.reps)) && Number(set.reps) > 0)) return;
  if (!isBodyweightExercise(exercise) && !setLoads.every((set) => Number.isFinite(Number(set.weight)) && Number(set.weight) > 0)) return;

  const dateRecords = state.data.records[state.selectedDate] ?? [];
  const nextRecord = {
    id: state.editingRecordId ?? createId(),
    body: state.activeBody,
    exercise,
    weight,
    reps,
    sets,
    setLoads,
    setNotes: setLoads.map((set) => set.note ?? ""),
    createdAt: state.editingRecordId ? dateRecords.find((record) => record.id === state.editingRecordId)?.createdAt ?? new Date().toISOString() : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  state.data.records[state.selectedDate] = state.editingRecordId
    ? dateRecords.map((record) => (record.id === state.editingRecordId ? nextRecord : record))
    : [...dateRecords, nextRecord];

  await saveData();
  clearEditMode();
  clearForm();
  render();
  if (!state.data.records[state.selectedDate]?.length) applySuggestedEntry();
});

function createDefaultData() {
  return { account: ACCOUNT_NAME, records: {}, bodyParts: structuredClone(defaultBodies), updatedAt: null };
}

async function loadData() {
  try {
    const response = await fetch(API_URL, { cache: "no-store" });
    if (!response.ok) throw new Error("Failed to load data");
    state.data = normalizeData(await response.json());
    ensureActiveBody();
    render();
    if (!state.hasAppliedInitialSuggestion) {
      applySuggestedEntry();
      state.hasAppliedInitialSuggestion = true;
    }
  } catch {
    render();
  }
}

async function saveData() {
  state.isSaving = true;
  try {
    const response = await fetch(API_URL, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state.data),
    });
    if (!response.ok) throw new Error("Failed to save data");
    state.data = normalizeData(await response.json());
    ensureActiveBody();
  } finally {
    state.isSaving = false;
  }
}

function normalizeData(data) {
  const incomingBodies = Array.isArray(data?.bodyParts) ? data.bodyParts : defaultBodies;
  const bodyParts = incomingBodies.map((body, index) => ({
    id: String(body.id || createBodyId(body.label || `body-${index}`)),
    label: String(body.label || `部位${index + 1}`),
    color: String(body.color || COLOR_POOL[index % COLOR_POOL.length]),
    exercises: Array.isArray(body.exercises) ? body.exercises.map(String).filter(Boolean) : [],
    targetPerWeek: Number.isFinite(Number(body.targetPerWeek)) ? Number(body.targetPerWeek) : 2,
  }));

  return {
    account: ACCOUNT_NAME,
    records: normalizeRecords(data && typeof data.records === "object" && !Array.isArray(data.records) ? data.records : {}),
    bodyParts: bodyParts.length ? bodyParts : structuredClone(defaultBodies),
    updatedAt: typeof data?.updatedAt === "string" ? data.updatedAt : null,
  };
}

function normalizeRecords(records) {
  return Object.fromEntries(Object.entries(records).map(([date, dateRecords]) => {
    const normalized = Array.isArray(dateRecords) ? dateRecords.map((record, index) => ({
      ...record,
      id: record?.id ? String(record.id) : `${date}-${index}`,
      createdAt: record?.createdAt ?? new Date().toISOString(),
    })) : [];
    return [date, normalized];
  }));
}

function render() {
  els.accountName.textContent = ACCOUNT_NAME;
  ensureActiveBody();
  renderViewTabs();
  renderTargetOptions();
  renderMonth();
  renderBodyTabs();
  renderBodySettings();
  renderEditor();
  renderTrends();
}

function switchView(view) {
  state.activeView = view;
  renderViewTabs();
}

function renderViewTabs() {
  const isEntry = state.activeView === "entry";
  els.entryViewButton.classList.toggle("active", isEntry);
  els.trendViewButton.classList.toggle("active", !isEntry);
  els.editorPanel.classList.toggle("hidden", !isEntry);
  els.trendPanel.classList.toggle("hidden", isEntry);
}

function renderTargetOptions() {
  if (els.newBodyTarget.children.length) return;
  els.newBodyTarget.replaceChildren(...TARGET_OPTIONS.map((value) => {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = `週${value}回`;
    if (value === 2) option.selected = true;
    return option;
  }));
}

function renderMonth() {
  const year = state.visibleMonth.getFullYear();
  const month = state.visibleMonth.getMonth();
  els.currentMonth.textContent = `${year}年 ${month + 1}月`;
  renderMonthlyProgress(year, month);

  const first = new Date(year, month, 1);
  const gridStart = new Date(year, month, 1 - first.getDay());
  const cells = [];

  for (let i = 0; i < 42; i += 1) {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + i);
    const key = toDateKey(date);
    const records = state.data.records[key] ?? [];
    const bodies = [...new Set(records.map((record) => record.body))];

    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "day-cell";
    if (date.getMonth() !== month) cell.classList.add("outside");
    if (key === toDateKey(new Date())) cell.classList.add("today");
    if (key === state.selectedDate) cell.classList.add("selected");
    cell.addEventListener("click", () => {
      state.selectedDate = key;
      state.visibleMonth = startOfMonth(date);
      clearEditMode();
      isCalendarDetailOpen = true;
      render();
      renderCalendarDetail();
    });

    const number = document.createElement("div");
    number.className = "day-number";
    number.textContent = date.getDate();

    const dots = document.createElement("div");
    dots.className = "body-dots";
    bodies.forEach((bodyId) => {
      const body = getBody(bodyId);
      const dot = document.createElement("span");
      dot.className = "body-dot";
      dot.style.background = body.color;
      dot.title = body.label;
      dots.appendChild(dot);
    });

    cell.append(number, dots);
    cells.push(cell);
  }

  els.calendarGrid.replaceChildren(...cells);
  renderCalendarDetail();
}

function renderMonthlyProgress(year, month) {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const items = state.data.bodyParts.map((body) => {
    const count = countBodyDaysInMonth(body.id, year, month);
    const target = Math.ceil((daysInMonth / 7) * body.targetPerWeek);
    const rate = target > 0 ? Math.min(100, Math.round((count / target) * 100)) : 100;

    const item = document.createElement("div");
    item.className = "legend-item";
    item.innerHTML = `
      <span class="swatch" style="background:${body.color}"></span>
      <span class="legend-label">${escapeHtml(body.label)}</span>
      <strong>${count}日 / 目標${target}日</strong>
      <span class="legend-rate" style="--rate:${rate}%">${rate}%</span>
    `;
    return item;
  });
  els.legend.replaceChildren(...items);
}

function renderBodyTabs() {
  const tabs = state.data.bodyParts.map((body) => {
    const tab = document.createElement("button");
    tab.className = `tab${body.id === state.activeBody ? " active" : ""}`;
    tab.type = "button";
    tab.dataset.body = body.id;
    tab.textContent = body.label;
    tab.addEventListener("click", () => {
      state.activeBody = body.id;
      clearEditMode();
      render();
      fillLatestEntryForBody(state.activeBody);
    });
    return tab;
  });
  els.bodyTabs.replaceChildren(...tabs);
}

function renderBodySettings() {
  const rows = state.data.bodyParts.map((body) => {
    const row = document.createElement("div");
    row.className = "body-setting";

    const targetOptions = TARGET_OPTIONS.map((value) => `<option value="${value}" ${value === body.targetPerWeek ? "selected" : ""}>週${value}回</option>`).join("");
    const exercises = body.exercises.map((exercise, index) => `
      <div class="exercise-chip">
        <span>${escapeHtml(exercise)}</span>
        <button type="button" data-action="delete-exercise" data-exercise-index="${index}">種目削除</button>
      </div>
    `).join("");

    row.innerHTML = `
      <div class="body-setting-head">
        <span class="swatch" style="background:${body.color}"></span>
        <strong>${escapeHtml(body.label)}</strong>
        <select data-action="target">${targetOptions}</select>
        <button type="button" class="delete-config-button" data-action="delete-body">部位削除</button>
      </div>
      <div class="exercise-list">${exercises}</div>
      <div class="settings-row">
        <input type="text" placeholder="種目名" data-action="new-exercise" />
        <button type="button" class="mini-button" data-action="add-exercise">＋</button>
      </div>
    `;

    row.querySelector('[data-action="target"]').addEventListener("change", async (event) => {
      body.targetPerWeek = Number(event.target.value);
      await saveData();
      render();
    });

    row.querySelector('[data-action="delete-body"]').addEventListener("click", async () => {
      state.data.bodyParts = state.data.bodyParts.filter((item) => item.id !== body.id);
      if (state.activeBody === body.id) state.activeBody = state.data.bodyParts[0]?.id ?? "";
      await saveData();
      render();
    });

    row.querySelector('[data-action="add-exercise"]').addEventListener("click", async () => {
      const input = row.querySelector('[data-action="new-exercise"]');
      const exercise = input.value.trim();
      if (!exercise || body.exercises.includes(exercise)) return;
      body.exercises.push(exercise);
      input.value = "";
      await saveData();
      render();
    });

    row.querySelectorAll('[data-action="delete-exercise"]').forEach((button) => {
      button.addEventListener("click", async () => {
        const index = Number(button.dataset.exerciseIndex);
        if (!Number.isInteger(index) || index < 0) return;
        body.exercises = body.exercises.filter((_, itemIndex) => itemIndex !== index);
        await saveData();
        render();
      });
    });

    return row;
  });
  els.bodySettingsList.replaceChildren(...rows);
}

function renderEditor() {
  const selected = parseDateKey(state.selectedDate);
  const active = getBody(state.activeBody);
  els.selectedDateTitle.textContent = `${selected.getFullYear()}年${selected.getMonth() + 1}月${selected.getDate()}日`;
  els.editActions.classList.toggle("hidden", !state.editingRecordId);
  els.submitButton.textContent = state.editingRecordId ? "編集内容を保存" : "記録を保存";

  const options = active.exercises.map((exercise) => {
    const option = document.createElement("option");
    option.value = exercise;
    option.textContent = exercise;
    return option;
  });
  const previousExercise = els.exerciseSelect.value;
  els.exerciseSelect.replaceChildren(...options);
  if (active.exercises.includes(previousExercise)) els.exerciseSelect.value = previousExercise;
  renderRecommendationNote();
  renderRecentList();
}

function renderRecentList() {
  const recentItems = getRecentByBody(state.activeBody, state.selectedDate).slice(1, 2);
  if (recentItems.length === 0) {
    els.recentList.innerHTML = `<div class="empty">2個前の参考記録はまだありません。</div>`;
    return;
  }

  els.recentList.replaceChildren(...recentItems.map((item) => {
    const wrapper = document.createElement("div");
    wrapper.className = "recent-item";
    wrapper.innerHTML = `<div><strong>${escapeHtml(item.exercise)}</strong><div class="record-meta">${formatDateKey(item.date)} / ${formatRecordLoad(item)}${formatNotesInline(item)}</div></div>`;

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "copy-button";
    copy.textContent = "コピー";
    copy.addEventListener("click", () => fillFormFromRecord(item, true));
    wrapper.append(copy);
    return wrapper;
  }));
}

function renderCalendarDetail() {
  if (!isCalendarDetailOpen) {
    els.calendarDetail.classList.add("hidden");
    els.calendarDetail.replaceChildren();
    return;
  }

  const date = parseDateKey(state.selectedDate);
  const records = state.data.records[state.selectedDate] ?? [];
  if (records.length === 0) {
    els.calendarDetail.classList.add("hidden");
    els.calendarDetail.replaceChildren();
    return;
  }

  const panel = document.createElement("div");
  panel.className = "calendar-detail-panel";
  panel.innerHTML = `
    <div class="calendar-detail-head">
      <strong>${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日</strong>
      <button type="button" class="close-detail-button" aria-label="詳細を閉じる">閉じる</button>
    </div>
  `;

  panel.querySelector("button").addEventListener("click", () => {
    isCalendarDetailOpen = false;
    renderCalendarDetail();
  });

  const list = document.createElement("div");
  list.className = "calendar-detail-list";

  records.forEach((record, recordIndex) => {
      const body = getBody(record.body);
      const item = document.createElement("div");
      item.className = "calendar-detail-record";
      item.innerHTML = `
        <div>
          <strong style="color:${body.color}">${escapeHtml(body.label)}</strong>
          <span>${escapeHtml(record.exercise)}</span>
          <div class="record-meta">${formatRecordLoad(record)}</div>
          ${formatNotesBlock(record)}
        </div>
      `;

      const actions = document.createElement("div");
      actions.className = "record-actions";

      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "edit-button";
      edit.textContent = "編集";
      edit.addEventListener("click", () => startEditRecord(record));

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "delete-button";
      remove.textContent = "記録削除";
      remove.ariaLabel = "記録を削除";
      remove.addEventListener("click", async () => {
        state.data.records[state.selectedDate] = records.filter((_, index) => index !== recordIndex);
        if (state.data.records[state.selectedDate].length === 0) delete state.data.records[state.selectedDate];
        await saveData();
        if (state.editingRecordId === record.id) clearEditMode();
        render();
      });

      actions.append(edit, remove);
      item.append(actions);
    list.append(item);
  });

  panel.append(list);
  els.calendarDetail.replaceChildren(panel);
  els.calendarDetail.classList.remove("hidden");
}

function renderTrends() {
  const body = getBody(state.activeBody);
  els.trendTitle.textContent = `${body.label}の推移`;
  const records = getAllRecords()
    .filter((item) => item.body === state.activeBody)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  drawChart(records, body.color);

  if (records.length === 0) {
    els.trendTable.innerHTML = `<div class="empty">推移データはまだありません。</div>`;
    return;
  }

  els.trendTable.replaceChildren(...records.slice().reverse().map((record) => {
    const row = document.createElement("div");
    row.className = "trend-row";
    row.innerHTML = `
      <strong>${formatDateKey(record.date)}</strong>
      <span>${escapeHtml(record.exercise)}</span>
      <span class="trend-meta">${formatRecordLoad(record)}${formatNotesInline(record)}</span>
    `;
    return row;
  }));
}

function drawChart(records, color) {
  const canvas = els.trendChart;
  const ctx = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#fbfcfb";
  ctx.fillRect(0, 0, width, height);

  const padding = { top: 26, right: 28, bottom: 42, left: 52 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  ctx.strokeStyle = "#dce3dd";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 4; i += 1) {
    const y = padding.top + (chartHeight / 4) * i;
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
  }
  ctx.stroke();

  const weightedRecords = records.filter((record) => Number.isFinite(getRecordMaxWeight(record)) && getRecordMaxWeight(record) > 0);
  if (records.length === 0 || weightedRecords.length === 0) {
    ctx.fillStyle = "#69756e";
    ctx.font = "16px Segoe UI, sans-serif";
    ctx.fillText(records.length === 0 ? "記録を保存するとグラフが表示されます" : "自重種目は表で推移を確認できます", padding.left, height / 2);
    return;
  }

  const values = weightedRecords.map((record) => getRecordMaxWeight(record));
  const max = Math.max(...values, 10);
  const min = Math.min(...values, 0);
  const range = Math.max(max - min, 1);

  ctx.fillStyle = "#69756e";
  ctx.font = "12px Segoe UI, sans-serif";
  for (let i = 0; i <= 4; i += 1) {
    const value = max - (range / 4) * i;
    const y = padding.top + (chartHeight / 4) * i;
    ctx.fillText(`${value.toFixed(value % 1 ? 1 : 0)}kg`, 8, y + 4);
  }

  const points = weightedRecords.map((record, index) => {
    const x = weightedRecords.length === 1 ? padding.left + chartWidth / 2 : padding.left + (chartWidth / (weightedRecords.length - 1)) * index;
    const y = padding.top + chartHeight - ((getRecordMaxWeight(record) - min) / range) * chartHeight;
    return { x, y, record };
  });

  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  points.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
  ctx.stroke();

  points.forEach((point) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
    ctx.fill();
  });

  const labelPoints = points.filter((_, index) => index === 0 || index === points.length - 1 || index % Math.ceil(points.length / 5) === 0);
  ctx.fillStyle = "#69756e";
  ctx.font = "12px Segoe UI, sans-serif";
  labelPoints.forEach((point) => ctx.fillText(shortDate(point.record.date), point.x - 18, height - 18));
}

function countBodyDaysInMonth(bodyId, year, month) {
  return Object.entries(state.data.records).filter(([dateKey, records]) => {
    const date = parseDateKey(dateKey);
    return date.getFullYear() === year && date.getMonth() === month && records.some((record) => record.body === bodyId);
  }).length;
}

function getAllRecords() {
  return Object.entries(state.data.records).flatMap(([date, records]) => records.map((record) => ({ ...record, date })));
}

function getRecentByBody(body, beforeDate) {
  return getAllRecords()
    .filter((record) => record.body === body && record.date < beforeDate)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

function getLatestTrainingDateBefore(dateKey) {
  return Object.keys(state.data.records)
    .filter((key) => key < dateKey && (state.data.records[key] ?? []).length > 0)
    .sort((a, b) => b.localeCompare(a))[0];
}

function getRecommendedBody(dateKey) {
  const todayRecords = state.data.records[dateKey] ?? [];
  if (todayRecords.length > 0) return todayRecords[todayRecords.length - 1].body;

  const lastDate = getLatestTrainingDateBefore(dateKey);
  if (!lastDate) return state.data.bodyParts[0]?.id ?? "";

  const lastRecords = state.data.records[lastDate] ?? [];
  const lastBody = lastRecords[lastRecords.length - 1]?.body;
  const order = state.data.bodyParts.map((body) => body.id);
  const lastIndex = order.indexOf(lastBody);
  return order[lastIndex === -1 ? 0 : (lastIndex + 1) % order.length] ?? "";
}

function applySuggestedEntry() {
  state.activeBody = getRecommendedBody(state.selectedDate);
  renderEditor();
  renderTrends();
  fillLatestEntryForBody(state.activeBody);
}

function fillLatestEntryForBody(bodyId) {
  if (state.editingRecordId) return;
  const body = getBody(bodyId);
  const latest = getRecentByBody(bodyId, state.selectedDate)[0];
  const exercise = latest?.exercise ?? body.exercises[0] ?? "";
  els.exerciseSelect.value = exercise;
  els.setsInput.value = latest ? normalizeSets(latest) : 3;
  renderSetNoteControls(getRecordSetLoads(latest));
}

function fillFormFromRecord(record, keepAddMode = false) {
  if (!keepAddMode) state.editingRecordId = record.id;
  state.activeBody = record.body;
  renderEditor();
  renderTrends();
  els.exerciseSelect.value = record.exercise;
  els.setsInput.value = normalizeSets(record);
  renderSetNoteControls(getRecordSetLoads(record));
}

function startEditRecord(record) {
  switchView("entry");
  fillFormFromRecord(record);
  els.entryForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

function clearEditMode() {
  state.editingRecordId = null;
  els.editActions.classList.add("hidden");
  els.submitButton.textContent = "記録を保存";
}

function clearForm() {
  els.setsInput.value = 3;
  renderSetNoteControls([]);
}

function renderRecommendationNote() {
  const recommendedBody = getRecommendedBody(state.selectedDate);
  const body = getBody(recommendedBody);
  const latest = getRecentByBody(recommendedBody, state.selectedDate)[0];
  const exercise = latest?.exercise ?? body.exercises[0] ?? "";
  const detail = latest ? `前回: ${formatRecordLoad(latest)}` : "前回記録なし";
  els.recommendationNote.innerHTML = `<strong>今日の推奨: ${escapeHtml(body.label)} / ${escapeHtml(exercise)}</strong><span>${detail}</span>${formatWarningNotes(latest)}`;
}

function changeSetCount(delta) {
  const current = Math.max(1, Number(els.setsInput.value) || 3);
  els.setsInput.value = Math.max(1, current + delta);
  renderSetNoteControls();
}

function renderSetNoteControls(existingLoads = collectSetLoads()) {
  const sets = Math.max(1, Number(els.setsInput.value) || 3);
  const isBodyweight = isBodyweightExercise(els.exerciseSelect.value);
  const rows = [];

  for (let index = 0; index < sets; index += 1) {
    const row = document.createElement("div");
    row.className = "set-note-row";
    const savedLoad = existingLoads[index] ?? {};
    const saved = normalizeNoteText(savedLoad.note ?? "");
    row.innerHTML = `
      <div class="set-note-summary">
        <strong>${index + 1}セット目</strong>
        <span>${escapeHtml(formatSetLoadSummary(savedLoad, isBodyweight))}</span>
      </div>
      <div class="set-load-inputs">
        <label class="${isBodyweight ? "hidden" : ""}">重量
          <input class="set-weight" type="number" min="0" step="0.5" inputmode="decimal" value="${escapeHtml(savedLoad.weight ?? "")}" />
        </label>
        <label>回数
          <input class="set-reps" type="number" min="0" step="1" inputmode="numeric" value="${escapeHtml(savedLoad.reps ?? "")}" />
        </label>
      </div>
      <button type="button" class="note-toggle-button" aria-label="${index + 1}セット目の備考">+</button>
      <div class="note-controls">
        <textarea class="note-custom" rows="2" placeholder="備考を直接入力">${escapeHtml(saved)}</textarea>
        <label><input class="note-option" type="checkbox" value="次回重量アップ" ${saved.includes("次回重量アップ") ? "checked" : ""}>次回重量アップ</label>
        <label class="effort-option"><input class="note-option effort-check" type="checkbox" value="全力の%でやめた" ${saved.includes("全力の") ? "checked" : ""}>全力の
          <select class="effort-percent">
            ${EFFORT_OPTIONS.map((value) => `<option value="${value}" ${saved.includes(`全力の${value}%`) ? "selected" : ""}>${value}</option>`).join("")}
          </select>%でやめた
        </label>
        <label><input class="note-option" type="checkbox" value="痛みにつき中断" ${saved.includes("痛みにつき中断") ? "checked" : ""}>痛みにつき中断</label>
      </div>
    `;
    row.querySelector(".note-toggle-button").addEventListener("click", () => row.classList.toggle("open"));
    row.querySelectorAll(".set-weight, .set-reps").forEach((input) => {
      input.addEventListener("input", () => {
        const summary = row.querySelector(".set-note-summary span");
        summary.textContent = formatSetLoadSummary(readSetLoadRow(row), isBodyweight);
      });
    });
    rows.push(row);
  }

  els.setNotesList.replaceChildren(...rows);
}

function collectSetNotes() {
  return collectSetLoads().map((set) => set.note);
}

function collectSetLoads() {
  return [...els.setNotesList.querySelectorAll(".set-note-row")].map((row) => {
    const setLoad = readSetLoadRow(row);
    const custom = row.querySelector(".note-custom")?.value.trim() ?? "";
    const notes = custom ? [custom] : [];
    row.querySelectorAll(".note-option:checked").forEach((input) => {
      if (input.classList.contains("effort-check")) {
        notes.push(`全力の${row.querySelector(".effort-percent")?.value ?? "80"}%でやめた`);
      } else {
        notes.push(input.value);
      }
    });
    setLoad.note = [...new Set(notes)].join(" / ");
    return setLoad;
  });
}

function readSetLoadRow(row) {
  const exercise = els.exerciseSelect.value;
  const isBodyweight = isBodyweightExercise(exercise);
  const weightValue = row.querySelector(".set-weight")?.value ?? "";
  const repsValue = row.querySelector(".set-reps")?.value ?? "";
  return {
    weight: isBodyweight ? null : (weightValue === "" ? null : Number(weightValue)),
    reps: repsValue === "" ? null : Number(repsValue),
    note: "",
  };
}

function getBody(id) {
  return state.data.bodyParts.find((body) => body.id === id) ?? { id, label: id || "未設定", color: "#69756e", exercises: [], targetPerWeek: 0 };
}

function ensureActiveBody() {
  if (!state.data.bodyParts.some((body) => body.id === state.activeBody)) {
    state.activeBody = state.data.bodyParts[0]?.id ?? "";
  }
}

function isBodyweightExercise(exercise) {
  return BODYWEIGHT_EXERCISES.has(exercise);
}

function normalizeSets(record) {
  const sets = Number(record.sets);
  return Number.isFinite(sets) && sets > 0 ? sets : 3;
}

function getRecordSetLoads(record) {
  if (!record) return Array.from({ length: 3 }, () => ({ weight: null, reps: null, note: "" }));
  if (Array.isArray(record.setLoads) && record.setLoads.length > 0) {
    return record.setLoads.map((set, index) => ({
      weight: set.weight === null || set.weight === undefined || set.weight === "" ? null : Number(set.weight),
      reps: set.reps === null || set.reps === undefined || set.reps === "" ? null : Number(set.reps),
      note: normalizeNoteText(set.note ?? record.setNotes?.[index] ?? ""),
    }));
  }

  const sets = normalizeSets(record);
  return Array.from({ length: sets }, (_, index) => ({
    weight: record.weight === null || record.weight === undefined || record.weight === "" ? null : Number(record.weight),
    reps: record.reps === null || record.reps === undefined || record.reps === "" ? null : Number(record.reps),
    note: normalizeNoteText(record.setNotes?.[index] ?? ""),
  }));
}

function getRecordMaxWeight(record) {
  const weights = getRecordSetLoads(record)
    .map((set) => Number(set.weight))
    .filter((value) => Number.isFinite(value) && value > 0);
  return weights.length ? Math.max(...weights) : NaN;
}

function normalizeNoteText(note) {
  if (Array.isArray(note)) return note.filter(Boolean).join(" / ");
  return typeof note === "string" ? note : "";
}

function getRecordNotes(record) {
  if (Array.isArray(record?.setLoads)) {
    return record.setLoads.map((set, index) => normalizeNoteText(set.note ?? record.setNotes?.[index] ?? "")).filter(Boolean);
  }
  return (record?.setNotes ?? []).map(normalizeNoteText).filter(Boolean);
}

function formatRecordLoad(record) {
  const isBodyweight = isBodyweightExercise(record.exercise);
  const loads = getRecordSetLoads(record);
  return loads.map((set, index) => `${index + 1}set: ${formatSetLoadSummary(set, isBodyweight)}`).join(" / ");
}

function formatSetLoadSummary(set, isBodyweight = false) {
  const reps = Number.isFinite(Number(set?.reps)) && Number(set.reps) > 0 ? `${Number(set.reps)}rep` : "回数未入力";
  if (isBodyweight) return reps;
  const weight = Number.isFinite(Number(set?.weight)) && Number(set.weight) > 0 ? `${Number(set.weight)}kg` : "重量未入力";
  return `${weight} × ${reps}`;
}

function formatNotesInline(record) {
  const notes = getRecordNotes(record);
  if (notes.length === 0) return "";
  return ` / 備考: ${notes.map(escapeHtml).join(" | ")}`;
}

function formatNotesBlock(record) {
  const notes = getRecordNotes(record);
  if (notes.length === 0) return `<div class="record-notes empty-notes">備考なし</div>`;
  return `<ul class="record-notes">${notes.map((note, index) => `<li><strong>${index + 1}セット目</strong><span>${escapeHtml(note)}</span></li>`).join("")}</ul>`;
}

function formatWarningNotes(record) {
  const notes = getRecordNotes(record);
  if (notes.length === 0) return "";
  const items = notes.map((note) => `<li class="${note.includes("次回重量アップ") ? "urgent" : ""}">${escapeHtml(note)}</li>`).join("");
  return `<div class="recommendation-warning"><strong>前回備考あり</strong><ul>${items}</ul></div>`;
}

function createBodyId(label) {
  const base = label.toLowerCase().replace(/\s+/g, "-").replace(/[^\w-]/g, "") || `body-${Date.now()}`;
  let id = base;
  let count = 2;
  while (state.data.bodyParts?.some((body) => body.id === id)) {
    id = `${base}-${count}`;
    count += 1;
  }
  return id;
}

function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatDateKey(key) {
  const date = parseDateKey(key);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function shortDate(key) {
  const date = parseDateKey(key);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date, count) {
  return new Date(date.getFullYear(), date.getMonth() + count, 1);
}

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

render();
loadData();
setInterval(loadData, 10000);
