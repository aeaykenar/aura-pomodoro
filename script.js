const STORAGE_VERSION = 2;
const STORAGE_KEY = 'auraPomodoroState';
const LEGACY_SETTINGS_KEY = 'auraSettings';
const LEGACY_TASKS_KEY = 'auraTasks';

const DEFAULT_SETTINGS = {
    pomodoro: 25,
    shortBreak: 5,
    longBreak: 15,
    autoBreak: false,
    sound: true,
    notifications: false,
    soundChoice: 'chime',
    theme: 'aura'
};

const SETTING_LIMITS = {
    pomodoro: { min: 1, max: 60 },
    shortBreak: { min: 1, max: 30 },
    longBreak: { min: 1, max: 60 }
};

const MODE_LABELS = {
    pomodoro: 'Time to focus',
    shortBreak: 'Time for a break',
    longBreak: 'Time for a long break'
};

const SOUND_SOURCES = {
    chime: 'https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3',
    soft: 'https://assets.mixkit.co/active_storage/sfx/2870/2870-preview.mp3',
    ambient: 'https://assets.mixkit.co/active_storage/sfx/2196/2196-preview.mp3'
};

const THEME_VARIABLES = {
    aura: {
        '--bg-pomodoro': 'linear-gradient(135deg, #17182a 0%, #4a192c 100%)',
        '--bg-shortBreak': 'linear-gradient(135deg, #071f1c 0%, #0f4c3b 52%, #12342f 100%)',
        '--bg-longBreak': 'linear-gradient(135deg, #071426 0%, #123d63 48%, #18224a 100%)',
        '--accent-pomodoro': '#ff4757',
        '--accent-shortBreak': '#2ed573',
        '--accent-longBreak': '#4dabf7'
    },
    forest: {
        '--bg-pomodoro': 'linear-gradient(135deg, #101814 0%, #344c2f 100%)',
        '--bg-shortBreak': 'linear-gradient(135deg, #071f1c 0%, #145239 100%)',
        '--bg-longBreak': 'linear-gradient(135deg, #081521 0%, #173d4a 100%)',
        '--accent-pomodoro': '#a3e635',
        '--accent-shortBreak': '#34d399',
        '--accent-longBreak': '#38bdf8'
    },
    ocean: {
        '--bg-pomodoro': 'linear-gradient(135deg, #101629 0%, #2d355d 100%)',
        '--bg-shortBreak': 'linear-gradient(135deg, #062128 0%, #0d5b68 100%)',
        '--bg-longBreak': 'linear-gradient(135deg, #061426 0%, #164378 100%)',
        '--accent-pomodoro': '#7dd3fc',
        '--accent-shortBreak': '#22d3ee',
        '--accent-longBreak': '#60a5fa'
    }
};

let state = {
    mode: 'pomodoro',
    timeLeft: DEFAULT_SETTINGS.pomodoro * 60,
    isActive: false,
    timerId: null,
    endTime: null,
    settings: { ...DEFAULT_SETTINGS },
    tasks: [],
    activeTaskId: null,
    stats: createTodayStats()
};

const timerText = document.getElementById('timer-text');
const timerLabel = document.getElementById('timer-label');
const activeTaskLabel = document.getElementById('active-task-label');
const progressFill = document.getElementById('timer-progress');
const startBtn = document.getElementById('start-btn');
const resetBtn = document.getElementById('reset-btn');
const modeBtns = document.querySelectorAll('.mode-btn');
const settingsBtn = document.getElementById('settings-btn');
const settingsModal = document.getElementById('settings-modal');
const closeSettings = document.getElementById('close-settings');
const saveSettings = document.getElementById('save-settings');
const taskInput = document.getElementById('task-input');
const taskEstimateInput = document.getElementById('task-estimate-input');
const taskList = document.getElementById('task-list');
const emptyTasks = document.getElementById('empty-tasks');
const addTaskBtn = document.getElementById('add-task-btn');
const clearCompletedBtn = document.getElementById('clear-completed-btn');
const taskInputContainer = document.getElementById('task-input-container');
const saveTaskBtn = document.getElementById('save-task-btn');
const notificationSound = document.getElementById('notification-sound');
const todayFocusCount = document.getElementById('today-focus-count');
const todayFocusMinutes = document.getElementById('today-focus-minutes');
const cycleCount = document.getElementById('cycle-count');
const themeSelect = document.getElementById('pref-theme');

const radius = progressFill.r.baseVal.value;
const circumference = 2 * Math.PI * radius;
progressFill.style.strokeDasharray = `${circumference} ${circumference}`;
progressFill.style.strokeDashoffset = circumference;

function todayKey() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function createId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
    }

    return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function createTodayStats() {
    return {
        date: todayKey(),
        focusSessions: 0,
        focusMinutes: 0,
        cycleFocuses: 0
    };
}

function ensureTodayStats() {
    if (!state.stats || state.stats.date !== todayKey()) {
        state.stats = createTodayStats();
        saveState();
    }
}

function clampNumber(value, key) {
    const fallback = DEFAULT_SETTINGS[key];
    const parsed = Number.parseInt(value, 10);
    const limits = SETTING_LIMITS[key];

    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(Math.max(parsed, limits.min), limits.max);
}

function clampEstimate(value) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed)) return 1;
    return Math.min(Math.max(parsed, 1), 12);
}

function normalizeSettings(settings = {}) {
    const soundChoice = SOUND_SOURCES[settings.soundChoice] ? settings.soundChoice : DEFAULT_SETTINGS.soundChoice;
    const theme = ['aura', 'forest', 'ocean'].includes(settings.theme) ? settings.theme : DEFAULT_SETTINGS.theme;

    return {
        pomodoro: clampNumber(settings.pomodoro, 'pomodoro'),
        shortBreak: clampNumber(settings.shortBreak, 'shortBreak'),
        longBreak: clampNumber(settings.longBreak, 'longBreak'),
        autoBreak: Boolean(settings.autoBreak),
        sound: settings.sound !== false,
        notifications: Boolean(settings.notifications),
        soundChoice,
        theme
    };
}

function normalizeTasks(tasks) {
    if (!Array.isArray(tasks)) return [];

    return tasks
        .filter(task => task && typeof task.text === 'string')
        .map(task => ({
            id: task.id || createId(),
            text: task.text,
            completed: Boolean(task.completed),
            estimate: clampEstimate(task.estimate),
            pomodoros: Math.min(Math.max(Number.parseInt(task.pomodoros, 10) || 0, 0), clampEstimate(task.estimate))
        }));
}

function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: STORAGE_VERSION,
        settings: state.settings,
        tasks: state.tasks,
        activeTaskId: state.activeTaskId,
        stats: state.stats
    }));
}

function loadState() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
        if (saved && saved.version === STORAGE_VERSION) {
            state.settings = normalizeSettings(saved.settings);
            state.tasks = normalizeTasks(saved.tasks);
            state.activeTaskId = saved.activeTaskId || null;
            state.stats = saved.stats && saved.stats.date ? saved.stats : createTodayStats();
            return;
        }
    } catch {
        // Fall back to legacy keys below.
    }

    try {
        const legacySettings = JSON.parse(localStorage.getItem(LEGACY_SETTINGS_KEY));
        if (legacySettings) state.settings = normalizeSettings(legacySettings);
    } catch {
        state.settings = normalizeSettings();
    }

    try {
        const legacyTasks = JSON.parse(localStorage.getItem(LEGACY_TASKS_KEY));
        state.tasks = normalizeTasks(legacyTasks);
    } catch {
        state.tasks = [];
    }

    state.stats = createTodayStats();
    saveState();
}

function getActiveTask() {
    return state.tasks.find(task => task.id === state.activeTaskId && !task.completed) || null;
}

function ensureActiveTask() {
    if (!state.activeTaskId) return;
    if (!getActiveTask()) state.activeTaskId = null;
}

function setProgress(percent) {
    const clampedPercent = Math.min(Math.max(percent, 0), 100);
    const offset = circumference - (clampedPercent / 100) * circumference;
    progressFill.style.strokeDashoffset = offset;
}

function updateDisplay() {
    ensureTodayStats();

    const safeTimeLeft = Math.max(state.timeLeft, 0);
    const minutes = Math.floor(safeTimeLeft / 60);
    const seconds = safeTimeLeft % 60;
    const totalTime = state.settings[state.mode] * 60;
    const percent = totalTime > 0 ? ((totalTime - safeTimeLeft) / totalTime) * 100 : 0;
    const activeTask = getActiveTask();

    timerText.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    timerLabel.textContent = MODE_LABELS[state.mode];
    activeTaskLabel.textContent = activeTask ? activeTask.text : 'No active task';
    todayFocusCount.textContent = state.stats.focusSessions;
    todayFocusMinutes.textContent = `${state.stats.focusMinutes}m`;
    cycleCount.textContent = `${state.stats.cycleFocuses}/4`;
    document.title = `${timerText.textContent} - Aura Pomodoro`;
    setProgress(percent);
}

function setTimerButton(active) {
    startBtn.innerHTML = active
        ? '<span aria-hidden="true">||</span> PAUSE'
        : '<span aria-hidden="true">&gt;</span> START';
}

function tick() {
    state.timeLeft = Math.max(Math.ceil((state.endTime - Date.now()) / 1000), 0);
    updateDisplay();

    if (state.timeLeft <= 0) {
        handleTimerEnd();
    }
}

function startTimer() {
    const timerContent = document.querySelector('.timer-content');

    if (state.isActive) {
        clearInterval(state.timerId);
        state.isActive = false;
        state.endTime = null;
        setTimerButton(false);
        timerContent.classList.remove('active');
        return;
    }

    state.endTime = Date.now() + state.timeLeft * 1000;
    state.isActive = true;
    state.timerId = setInterval(tick, 250);
    setTimerButton(true);
    timerContent.classList.add('active');
    tick();
}

function resetTimer() {
    const timerContent = document.querySelector('.timer-content');
    clearInterval(state.timerId);
    state.isActive = false;
    state.endTime = null;
    state.timeLeft = state.settings[state.mode] * 60;
    setTimerButton(false);
    timerContent.classList.remove('active');
    updateDisplay();
}

function completeFocusSession() {
    ensureTodayStats();
    state.stats.focusSessions += 1;
    state.stats.focusMinutes += state.settings.pomodoro;
    state.stats.cycleFocuses = Math.min(state.stats.cycleFocuses + 1, 4);

    const activeTask = getActiveTask();
    if (activeTask) {
        activeTask.pomodoros = Math.min(activeTask.pomodoros + 1, activeTask.estimate);
        if (activeTask.pomodoros >= activeTask.estimate) {
            activeTask.completed = true;
            state.activeTaskId = null;
        }
    }
}

function getNextModeAfterFocus() {
    return state.stats.cycleFocuses >= 4 ? 'longBreak' : 'shortBreak';
}

function handleTimerEnd() {
    const finishedMode = state.mode;
    const timerContent = document.querySelector('.timer-content');
    clearInterval(state.timerId);
    state.isActive = false;
    state.endTime = null;
    state.timeLeft = 0;
    setTimerButton(false);
    timerContent.classList.remove('active');

    if (finishedMode === 'pomodoro') completeFocusSession();
    if (finishedMode === 'longBreak') state.stats.cycleFocuses = 0;

    updateDisplay();
    saveState();
    renderTasks();
    playNotificationSound();
    sendDesktopNotification(finishedMode);

    if (finishedMode === 'pomodoro') {
        const nextMode = getNextModeAfterFocus();
        switchMode(nextMode);
        if (state.settings.autoBreak) startTimer();
        return;
    }

    alert('Time is up!');
}

function playNotificationSound() {
    if (!state.settings.sound) return;
    notificationSound.src = SOUND_SOURCES[state.settings.soundChoice] || SOUND_SOURCES.chime;
    const playback = notificationSound.play();
    if (playback) playback.catch(() => {});
}

function sendDesktopNotification(finishedMode) {
    if (!state.settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;

    const title = finishedMode === 'pomodoro' ? 'Focus complete' : 'Break complete';
    const body = finishedMode === 'pomodoro'
        ? 'Take a break. Your focus session was saved.'
        : 'Ready for the next focus session.';

    new Notification(title, { body });
}

function switchMode(newMode) {
    const timerContent = document.querySelector('.timer-content');
    state.mode = newMode;
    state.timeLeft = state.settings[newMode] * 60;
    state.isActive = false;
    state.endTime = null;
    clearInterval(state.timerId);
    setTimerButton(false);
    timerContent.classList.remove('active');

    modeBtns.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === newMode);
    });

    document.body.classList.remove('mode-pomodoro', 'mode-shortBreak', 'mode-longBreak');
    document.body.classList.add(`mode-${newMode}`);
    progressFill.style.stroke = `var(--accent-${newMode})`;
    updateDisplay();
}

function applyTheme() {
    const themeVariables = THEME_VARIABLES[state.settings.theme] || THEME_VARIABLES.aura;
    document.body.classList.remove('theme-aura', 'theme-forest', 'theme-ocean');
    document.body.classList.add(`theme-${state.settings.theme}`);

    Object.entries(themeVariables).forEach(([property, value]) => {
        document.body.style.setProperty(property, value);
    });

    progressFill.style.stroke = `var(--accent-${state.mode})`;
}

function renderTasks() {
    ensureActiveTask();
    emptyTasks.classList.toggle('hidden', state.tasks.length > 0);
    clearCompletedBtn.classList.toggle('hidden', !state.tasks.some(task => task.completed));
    taskList.innerHTML = '';

    state.tasks.forEach(task => {
        const li = document.createElement('li');
        li.className = `task-item ${task.completed ? 'completed' : ''} ${task.id === state.activeTaskId ? 'active-task' : ''}`;

        const checkbox = document.createElement('button');
        checkbox.type = 'button';
        checkbox.className = 'task-checkbox';
        checkbox.setAttribute('aria-label', task.completed ? 'Mark task incomplete' : 'Mark task complete');
        checkbox.setAttribute('aria-pressed', String(task.completed));
        checkbox.addEventListener('click', () => toggleTask(task.id));

        const text = document.createElement('span');
        text.className = 'task-text';
        text.textContent = task.text;

        const meta = document.createElement('span');
        meta.className = 'task-meta';
        meta.textContent = `${task.pomodoros}/${task.estimate}`;

        const setActiveBtn = createTaskButton('Set active task', 'Set');
        setActiveBtn.addEventListener('click', () => setActiveTask(task.id));

        const editBtn = createTaskButton('Edit task', 'Edit');
        editBtn.addEventListener('click', () => editTask(task.id));

        const deleteBtn = createTaskButton('Delete task', 'Del');
        deleteBtn.classList.add('delete-task');
        deleteBtn.addEventListener('click', () => deleteTask(task.id));

        li.append(checkbox, text, meta, setActiveBtn, editBtn, deleteBtn);
        taskList.appendChild(li);
    });

    saveState();
    updateDisplay();
}

function createTaskButton(label, text) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'task-action';
    button.setAttribute('aria-label', label);
    button.textContent = text;
    return button;
}

function toggleTask(taskId) {
    const task = state.tasks.find(item => item.id === taskId);
    if (!task) return;
    task.completed = !task.completed;
    if (task.completed && state.activeTaskId === taskId) state.activeTaskId = null;
    renderTasks();
}

function setActiveTask(taskId) {
    const task = state.tasks.find(item => item.id === taskId);
    if (!task || task.completed) return;
    state.activeTaskId = state.activeTaskId === taskId ? null : taskId;
    renderTasks();
}

function editTask(taskId) {
    const task = state.tasks.find(item => item.id === taskId);
    if (!task) return;

    const text = prompt('Task name', task.text);
    if (text === null || !text.trim()) return;

    const estimate = prompt('Estimated pomodoros', String(task.estimate));
    task.text = text.trim();
    task.estimate = clampEstimate(estimate);
    task.pomodoros = Math.min(task.pomodoros, task.estimate);
    renderTasks();
}

function deleteTask(taskId) {
    state.tasks = state.tasks.filter(task => task.id !== taskId);
    if (state.activeTaskId === taskId) state.activeTaskId = null;
    renderTasks();
}

function clearCompletedTasks() {
    state.tasks = state.tasks.filter(task => !task.completed);
    renderTasks();
}

function addTask() {
    const text = taskInput.value.trim();
    if (!text) return;

    const task = {
        id: createId(),
        text,
        completed: false,
        estimate: clampEstimate(taskEstimateInput.value),
        pomodoros: 0
    };

    state.tasks.push(task);
    ensureActiveTask();
    if (!state.activeTaskId) state.activeTaskId = task.id;
    taskInput.value = '';
    taskEstimateInput.value = '1';
    taskInputContainer.classList.add('hidden');
    renderTasks();
}

function updateSettingsInputs() {
    document.getElementById('pref-pomodoro').value = state.settings.pomodoro;
    document.getElementById('pref-short').value = state.settings.shortBreak;
    document.getElementById('pref-long').value = state.settings.longBreak;
    document.getElementById('pref-auto-break').checked = state.settings.autoBreak;
    document.getElementById('pref-sound').checked = state.settings.sound;
    document.getElementById('pref-notifications').checked = state.settings.notifications;
    document.getElementById('pref-sound-choice').value = state.settings.soundChoice;
    document.getElementById('pref-theme').value = state.settings.theme;
}

function saveSettingsFromModal() {
    state.settings = normalizeSettings({
        pomodoro: document.getElementById('pref-pomodoro').value,
        shortBreak: document.getElementById('pref-short').value,
        longBreak: document.getElementById('pref-long').value,
        autoBreak: document.getElementById('pref-auto-break').checked,
        sound: document.getElementById('pref-sound').checked,
        notifications: document.getElementById('pref-notifications').checked,
        soundChoice: document.getElementById('pref-sound-choice').value,
        theme: document.getElementById('pref-theme').value
    });

    if (state.settings.notifications) requestNotificationPermission();
    updateSettingsInputs();
    applyTheme();
    saveState();
    settingsModal.classList.add('hidden');
    resetTimer();
}

function requestNotificationPermission() {
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    Notification.requestPermission().then(permission => {
        if (permission !== 'granted') {
            state.settings.notifications = false;
            updateSettingsInputs();
            saveState();
        }
    });
}

function openSettings() {
    updateSettingsInputs();
    settingsModal.classList.remove('hidden');
    closeSettings.focus();
}

function closeSettingsModal() {
    settingsModal.classList.add('hidden');
    settingsBtn.focus();
}

function handleSettingsFocus(event) {
    if (settingsModal.classList.contains('hidden') || event.key !== 'Tab') return;

    const focusable = settingsModal.querySelectorAll('button, input, select');
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

function handleKeyboardShortcuts(event) {
    if (!settingsModal.classList.contains('hidden')) {
        if (event.key === 'Escape') closeSettingsModal();
        handleSettingsFocus(event);
        return;
    }

    if (event.target.matches('input, select, textarea')) return;

    if (event.code === 'Space') {
        event.preventDefault();
        startTimer();
    } else if (event.key.toLowerCase() === 'r') {
        resetTimer();
    } else if (event.key === '1') {
        switchMode('pomodoro');
    } else if (event.key === '2') {
        switchMode('shortBreak');
    } else if (event.key === '3') {
        switchMode('longBreak');
    }
}

startBtn.addEventListener('click', startTimer);
resetBtn.addEventListener('click', resetTimer);

modeBtns.forEach(btn => {
    btn.addEventListener('click', () => switchMode(btn.dataset.mode));
});

settingsBtn.addEventListener('click', openSettings);
closeSettings.addEventListener('click', closeSettingsModal);
saveSettings.addEventListener('click', saveSettingsFromModal);

themeSelect.addEventListener('change', () => {
    state.settings.theme = normalizeSettings({ ...state.settings, theme: themeSelect.value }).theme;
    applyTheme();
});

settingsModal.addEventListener('click', event => {
    if (event.target === settingsModal) closeSettingsModal();
});

addTaskBtn.addEventListener('click', () => {
    taskInputContainer.classList.toggle('hidden');
    if (!taskInputContainer.classList.contains('hidden')) taskInput.focus();
});

saveTaskBtn.addEventListener('click', addTask);
clearCompletedBtn.addEventListener('click', clearCompletedTasks);

taskInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') addTask();
});

taskEstimateInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') addTask();
});

document.addEventListener('keydown', handleKeyboardShortcuts);
document.addEventListener('visibilitychange', () => {
    if (state.isActive) tick();
});

function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js').catch(() => {});
    });
}

function init() {
    loadState();
    ensureTodayStats();
    applyTheme();
    updateSettingsInputs();
    notificationSound.src = SOUND_SOURCES[state.settings.soundChoice] || SOUND_SOURCES.chime;
    switchMode('pomodoro');
    renderTasks();
    registerServiceWorker();
}

init();
