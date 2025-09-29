// Объект состояния приложения
const appState = {
    activityData: {
        steps: 0,
        heartRate: 0
    },
    currentDate: new Date(),
    selectedDate: new Date()
};

// DOM элементы будут получены в initApp после полной инициализации
let taskInput, taskList, stepsElement, heartRateElement;

// Инициализация приложения
async function initApp() {
    try {
        // Получаем DOM элементы
        taskInput = document.getElementById('taskInput');
        taskList = document.getElementById('taskList');
        stepsElement = document.getElementById('steps');
        heartRateElement = document.getElementById('heartRate');
        
        // Проверяем необходимые DOM элементы
        if (!taskList || !stepsElement || !heartRateElement) {
            throw new Error('Не найдены необходимые DOM элементы');
        }
        
        console.log('✅ DOM элементы найдены');

        await loadTasks();
        initCalendar();
        setupLogout();
        startActivitySimulation();
        updateActivity();
        
        // Добавляем обработчик для кнопки добавления задач
        const addTaskBtn = document.getElementById('addTaskBtn');
        if (addTaskBtn) {
            addTaskBtn.addEventListener('click', addTask);
        }
        
        // Добавляем обработчик Enter для поля ввода задач
        if (taskInput) {
            taskInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    addTask();
                }
            });
        }
        
        // Добавляем обработчик для кнопки выбора даты
        const datePickerBtn = document.getElementById('datePickerBtn');
        if (datePickerBtn) {
            datePickerBtn.addEventListener('click', toggleDatePicker);
        }
        
        // Инициализируем панель аутентификации
        initAuthPanel();
        
        // Инициализируем отображение выбранной даты
        updateSelectedDateDisplay();
        
        // Устанавливаем начальный статус синхронизации
        if (window.db && window.auth) {
            updateSyncStatus('connecting');
            console.log('🔄 Проверяем подключение к Firestore...');
        } else {
            updateSyncStatus('offline');
            console.log('📱 Работаем в автономном режиме');
        }
        
    } catch (error) {
        console.error("Ошибка инициализации:", error);
        showError("Ошибка загрузки приложения");
    }
}

// Функция для безопасной очистки списка задач
function clearTaskList() {
    if (!taskList) return;
    
    // Очищаем все содержимое
    taskList.innerHTML = '';
}

// Загрузка задач (из Firestore или localStorage)
async function loadTasks() {
    if (!taskList) return;
    
    clearTaskList();
    
    try {
        const dateStr = formatFirestoreDate(appState.selectedDate);
        let tasks = [];
        let source = '';

        // Показываем индикатор загрузки
        const loadingIndicator = document.createElement('div');
        loadingIndicator.className = 'loading-indicator';
        loadingIndicator.textContent = 'Загрузка задач...';
        taskList.appendChild(loadingIndicator);

        if (window.firestoreWS) {
            try {
                const querySnapshot = await window.firestoreWS.collection("tasks").get();
                tasks = querySnapshot.docs
                    .map(doc => ({
                        id: doc.id,
                        ...doc.data()
                    }))
                    .filter(task => task.date === dateStr);
                    
                source = window.FirebaseWS && window.FirebaseWS.getConnectionStatus() ? 
                    'Firebase WebSocket' : 'Firebase Direct';
                updateSyncStatus('connected');
            } catch (error) {
                if (error.code === 'permission-denied') {
                    console.warn('Нет доступа к Firestore. Войдите в систему или настройте правила доступа');
                    updateSyncStatus('offline');
                } else {
                    console.warn('Firestore недоступен, используем localStorage:', error.message);
                    updateSyncStatus('error');
                }
                source = 'localStorage (fallback)';
                try {
                    const saved = localStorage.getItem('tasks') || '[]';
                    tasks = JSON.parse(saved).filter(task => task.date === dateStr);
                } catch (localError) {
                    console.error('Ошибка localStorage:', localError);
                    localStorage.removeItem('tasks');
                    tasks = [];
                }
            }
        } else {
            source = 'localStorage';
            updateSyncStatus('offline');
            try {
                const saved = localStorage.getItem('tasks') || '[]';
                tasks = JSON.parse(saved).filter(task => task.date === dateStr);
            } catch (localStorageError) {
                console.error('Ошибка чтения localStorage:', localStorageError);
                localStorage.removeItem('tasks'); // Очищаем поврежденные данные
                tasks = [];
            }
        }

        // Удаляем индикатор загрузки
        if (loadingIndicator && loadingIndicator.parentNode === taskList) {
            taskList.removeChild(loadingIndicator);
        }

        // Очищаем предыдущие сообщения
        const existingMessages = taskList.querySelectorAll('.empty-tasks-message, .error-message');
        existingMessages.forEach(msg => msg.remove());
        
        if (tasks.length === 0) {
            const emptyMessage = document.createElement('div');
            emptyMessage.className = 'empty-tasks-message';
            emptyMessage.textContent = 'На этот день задач нет. Добавьте первую!';
            taskList.appendChild(emptyMessage);
            return;
        }

        // Отображение задач
        tasks.forEach(task => {
            const li = document.createElement('li');
            li.dataset.id = task.id;
            li.innerHTML = `
                <input type="checkbox" onchange="toggleTask(this)" ${task.done ? 'checked' : ''}>
                <span class="${task.done ? 'done' : ''}">${task.text}</span>
                <button class="delete-task" onclick="deleteTask('${task.id}')">×</button>
            `;
            taskList.appendChild(li);
        });

    } catch (error) {
        console.error("Ошибка загрузки задач:", error);
        
        // Очищаем предыдущие сообщения
        const existingMessages = taskList.querySelectorAll('.empty-tasks-message, .error-message');
        existingMessages.forEach(msg => msg.remove());
        
        const errorMessage = document.createElement('div');
        errorMessage.className = 'error-message task-error';
        errorMessage.textContent = 'Не удалось загрузить задачи. Проверьте подключение к интернету.';
        taskList.appendChild(errorMessage);
    }
}

// Валидация задачи
function validateTask(text) {
    const errors = [];
    
    if (!text || text.trim().length === 0) {
        errors.push('Задача не может быть пустой');
    }
    
    if (text.length > 500) {
        errors.push('Задача слишком длинная (максимум 500 символов)');
    }
    
    return errors;
}

// Добавление новой задачи
async function addTask() {
    if (!taskInput || !taskList) {
        console.error('Необходимые DOM элементы не найдены');
        return;
    }
    
    const taskText = taskInput.value.trim();
    
    // Валидация
    const errors = validateTask(taskText);
    if (errors.length > 0) {
        showError(errors[0]);
        return;
    }
    
    try {
        const taskData = {
            text: taskText,
            done: false,
            date: formatFirestoreDate(appState.selectedDate),
            createdAt: window.db ? 
                firebase.firestore.FieldValue.serverTimestamp() : 
                new Date().toISOString()
        };

        if (window.firestoreWS) {
            try {
                await window.firestoreWS.collection("tasks").add(taskData);
                console.log('✅ Задача сохранена через', window.FirebaseWS && window.FirebaseWS.getConnectionStatus() ? 'WebSocket' : 'Firebase Direct');
            } catch (firestoreError) {
                console.warn('Firestore недоступен, сохраняем в localStorage:', firestoreError);
                // Fallback to localStorage
                const tasks = JSON.parse(localStorage.getItem('tasks') || '[]');
                tasks.push({ ...taskData, id: Date.now().toString(), createdAt: new Date().toISOString() });
                localStorage.setItem('tasks', JSON.stringify(tasks));
            }
        } else {
            const tasks = JSON.parse(localStorage.getItem('tasks') || '[]');
            tasks.push({ ...taskData, id: Date.now().toString() });
            localStorage.setItem('tasks', JSON.stringify(tasks));
        }

        taskInput.value = '';
        await loadTasks();
        
        // Уведомляем Firebase Status об изменении
        if (window.FirebaseStatusWidget) {
            window.FirebaseStatusWidget.onTaskAdded();
        }
        
        // Показываем успех
        showSuccess('Задача добавлена!');
        
    } catch (error) {
        console.error("Ошибка добавления задачи:", error);
        showError("Не удалось добавить задачу. Попробуйте еще раз.");
    }
}

// Обновление статуса задачи
async function toggleTask(checkbox) {
    if (!checkbox) return;
    
    const taskItem = checkbox.closest('li');
    if (!taskItem) return;
    
    const taskId = taskItem.dataset.id;
    const isDone = checkbox.checked;
    
    try {
        if (window.firestoreWS) {
            await window.firestoreWS.collection("tasks").doc(taskId).set({
                done: isDone,
                updatedAt: new Date().toISOString()
            });
        } else {
            const tasks = JSON.parse(localStorage.getItem('tasks')) || [];
            const taskIndex = tasks.findIndex(t => t.id === taskId);
            if (taskIndex !== -1) {
                tasks[taskIndex].done = isDone;
                localStorage.setItem('tasks', JSON.stringify(tasks));
            }
        }

        if (checkbox.nextElementSibling) {
            checkbox.nextElementSibling.classList.toggle('done');
        }
        
        // Уведомляем Firebase Status об изменении
        if (window.FirebaseStatusWidget) {
            window.FirebaseStatusWidget.onTaskUpdated();
        }
    } catch (error) {
        console.error("Ошибка обновления задачи:", error);
        checkbox.checked = !checkbox.checked;
        showError("Не удалось обновить задачу");
    }
}

// Удаление задачи
async function deleteTask(taskId) {
    if (!taskId || !confirm('Вы уверены, что хотите удалить эту задачу?')) return;
    
    try {
        if (window.firestoreWS) {
            try {
                await window.firestoreWS.collection("tasks").doc(taskId).delete();
            } catch (error) {
                // Fallback к localStorage при ошибке
                const tasks = JSON.parse(localStorage.getItem('tasks')) || [];
                const updatedTasks = tasks.filter(task => task.id !== taskId);
                localStorage.setItem('tasks', JSON.stringify(updatedTasks));
            }
        } else {
            const tasks = JSON.parse(localStorage.getItem('tasks')) || [];
            const updatedTasks = tasks.filter(task => task.id !== taskId);
            localStorage.setItem('tasks', JSON.stringify(updatedTasks));
        }
        await loadTasks();
        
        // Уведомляем Firebase Status об изменении
        if (window.FirebaseStatusWidget) {
            window.FirebaseStatusWidget.onTaskDeleted();
        }
        
    } catch (error) {
        console.error("Ошибка удаления задачи:", error);
        showError("Не удалось удалить задачу");
    }
}

// Вспомогательные функции
function formatFirestoreDate(date) {
    if (!date) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function showError(message) {
    showMessage(message, 'error');
}

function showSuccess(message) {
    showMessage(message, 'success');
}

function showMessage(message, type = 'info') {
    if (!message) return;
    
    // Удаляем предыдущие сообщения
    const existingMessages = document.querySelectorAll('.app-message');
    existingMessages.forEach(msg => msg.remove());
    
    const messageElement = document.createElement('div');
    messageElement.className = `app-message ${type}`;
    messageElement.textContent = message;
    messageElement.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 12px 20px;
        border-radius: 6px;
        color: white;
        font-weight: 500;
        z-index: 1000;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        ${type === 'error' ? 'background: #e74c3c;' : ''}
        ${type === 'success' ? 'background: #27ae60;' : ''}
        ${type === 'info' ? 'background: #3498db;' : ''}
    `;
    
    document.body.appendChild(messageElement);
    setTimeout(() => messageElement.remove(), 3000);
}

// Активность
function updateActivity() {
    if (stepsElement) stepsElement.textContent = appState.activityData.steps;
    if (heartRateElement) {
        heartRateElement.textContent = appState.activityData.heartRate || '—';
    }
}

function startActivitySimulation() {
    setInterval(() => {
        appState.activityData.steps += 10;
        updateActivity();
    }, 5000);
}

// Календарь


function initCalendar() {
    // Проверяем, не создан ли уже календарь
    let calendarContainer = document.querySelector('.calendar-container');
    if (calendarContainer) {
        calendarContainer.remove(); // Удаляем старый календарь
    }
    
    // Создаем контейнер для календаря
    calendarContainer = document.createElement('div');
    calendarContainer.className = 'calendar-container';
    calendarContainer.id = 'calendar';
    
    // Создаем элементы календаря
    const calendarHeader = document.createElement('div');
    calendarHeader.className = 'calendar-header';
    
    const prevMonthBtn = document.createElement('button');
    prevMonthBtn.className = 'calendar-nav-btn prev-month';
    prevMonthBtn.innerHTML = '‹';
    prevMonthBtn.title = 'Предыдущий месяц';
    
    const currentMonthEl = document.createElement('h3');
    currentMonthEl.className = 'current-month';
    
    const nextMonthBtn = document.createElement('button');
    nextMonthBtn.className = 'calendar-nav-btn next-month';
    nextMonthBtn.innerHTML = '›';
    nextMonthBtn.title = 'Следующий месяц';
    
    const calendarGrid = document.createElement('div');
    calendarGrid.className = 'calendar-grid';
    
    // Собираем структуру
    calendarHeader.appendChild(prevMonthBtn);
    calendarHeader.appendChild(currentMonthEl);
    calendarHeader.appendChild(nextMonthBtn);
    
    calendarContainer.appendChild(calendarHeader);
    calendarContainer.appendChild(calendarGrid);
    
    // Добавляем календарь в контейнер с кнопкой (скрытый по умолчанию)
    const taskInputContainer = document.querySelector('.task-input-container');
    if (taskInputContainer) {
        taskInputContainer.style.position = 'relative';
        taskInputContainer.appendChild(calendarContainer);
    } else {
        document.body.appendChild(calendarContainer);
    }

    function renderCalendar() {
        calendarGrid.innerHTML = `
            <div class="day-name">Пн</div>
            <div class="day-name">Вт</div>
            <div class="day-name">Ср</div>
            <div class="day-name">Чт</div>
            <div class="day-name">Пт</div>
            <div class="day-name">Сб</div>
            <div class="day-name">Вс</div>
        `;

        const monthNames = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", 
                          "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
        currentMonthEl.textContent = `${monthNames[appState.currentDate.getMonth()]} ${appState.currentDate.getFullYear()}`;

        const firstDay = new Date(appState.currentDate.getFullYear(), appState.currentDate.getMonth(), 1);
        const lastDay = new Date(appState.currentDate.getFullYear(), appState.currentDate.getMonth() + 1, 0);
        const prevLastDay = new Date(appState.currentDate.getFullYear(), appState.currentDate.getMonth(), 0).getDate();
        const firstDayIndex = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;

        // Дни предыдущего месяца
        for (let i = firstDayIndex; i > 0; i--) {
            const day = prevLastDay - i + 1;
            const dayElement = createDayElement(day, true);
            calendarGrid.appendChild(dayElement);
        }

        // Дни текущего месяца
        for (let i = 1; i <= lastDay.getDate(); i++) {
            const date = new Date(appState.currentDate.getFullYear(), appState.currentDate.getMonth(), i);
            const isToday = isSameDate(date, new Date());
            const isSelected = isSameDate(date, appState.selectedDate);
            
            const dayElement = createDayElement(i, false, isToday, isSelected);
            dayElement.addEventListener('click', () => {
                appState.selectedDate = date;
                renderCalendar();
                loadTasks();
                updateSelectedDateDisplay();
                // Автоматически скрываем календарь после выбора даты
                setTimeout(() => {
                    hideDatePicker();
                }, 150);
            });
            
            calendarGrid.appendChild(dayElement);
        }

        // Дни следующего месяца
        const totalDays = firstDayIndex + lastDay.getDate();
        const nextDays = 7 - (totalDays % 7);
        if (nextDays < 7) {
            for (let i = 1; i <= nextDays; i++) {
                const dayElement = createDayElement(i, true);
                calendarGrid.appendChild(dayElement);
            }
        }
    }

    // Используем глобальную функцию isSameDate

    function createDayElement(day, isOtherMonth, isToday = false, isSelected = false) {
        const dayElement = document.createElement('div');
        dayElement.classList.add('calendar-day');
        dayElement.textContent = day;
        
        if (isOtherMonth) {
            dayElement.classList.add('other-month');
        }
        if (isToday) {
            dayElement.classList.add('today');
        }
        if (isSelected) {
            dayElement.classList.add('selected');
        }
        
        return dayElement;
    }

    prevMonthBtn.addEventListener('click', () => {
        appState.currentDate.setMonth(appState.currentDate.getMonth() - 1);
        renderCalendar();
    });

    nextMonthBtn.addEventListener('click', () => {
        appState.currentDate.setMonth(appState.currentDate.getMonth() + 1);
        renderCalendar();
    });

    renderCalendar();
}

// Функция для показа/скрытия календаря
function toggleDatePicker() {
    const calendarContainer = document.querySelector('.calendar-container');
    const datePickerBtn = document.getElementById('datePickerBtn');
    
    if (!calendarContainer || !datePickerBtn) return;
    
    if (calendarContainer.classList.contains('visible')) {
        hideDatePicker();
    } else {
        showDatePicker();
    }
}

// Функция показа календаря
function showDatePicker() {
    const calendarContainer = document.querySelector('.calendar-container');
    const datePickerBtn = document.getElementById('datePickerBtn');
    
    if (!calendarContainer || !datePickerBtn) return;
    
    calendarContainer.style.display = 'block';
    // Небольшая задержка для плавной анимации
    setTimeout(() => {
        calendarContainer.classList.add('visible');
    }, 10);
    
    datePickerBtn.classList.add('active');
    datePickerBtn.title = 'Скрыть календарь';
    
    // Добавляем обработчик клика вне календаря
    setTimeout(() => {
        document.addEventListener('click', handleClickOutside);
    }, 100);
}

// Функция скрытия календаря
function hideDatePicker() {
    const calendarContainer = document.querySelector('.calendar-container');
    const datePickerBtn = document.getElementById('datePickerBtn');
    
    if (!calendarContainer || !datePickerBtn) return;
    
    calendarContainer.classList.remove('visible');
    datePickerBtn.classList.remove('active');
    datePickerBtn.title = 'Выбрать дату';
    
    // Убираем календарь из DOM после анимации
    setTimeout(() => {
        if (!calendarContainer.classList.contains('visible')) {
            calendarContainer.style.display = 'none';
        }
    }, 300);
    
    // Удаляем обработчик клика вне календаря
    document.removeEventListener('click', handleClickOutside);
}

// Обработчик клика вне календаря
function handleClickOutside(event) {
    const calendarContainer = document.querySelector('.calendar-container');
    const datePickerBtn = document.getElementById('datePickerBtn');
    
    if (!calendarContainer || !datePickerBtn) return;
    
    // Проверяем, что клик был не по календарю и не по кнопке
    if (!calendarContainer.contains(event.target) && event.target !== datePickerBtn) {
        hideDatePicker();
    }
}

// Функция инициализации панели аутентификации
function initAuthPanel() {
    const loginBtn = document.getElementById('login-btn');
    const logoutBtn = document.getElementById('logout-btn');
    
    if (loginBtn) {
        loginBtn.addEventListener('click', () => {
            window.location.href = 'login.html';
        });
    }
    
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            if (window.authModule) {
                const result = await window.authModule.logout();
                if (result.success) {
                    updateAuthPanel(null);
                    showMessage('Вы успешно вышли из системы', 'success');
                    // Перезагружаем задачи для работы с localStorage
                    await loadTasks();
                }
            }
        });
    }
    
    // Обновляем панель при изменении состояния аутентификации
    if (window.authModule) {
        window.authModule.onLoginCallback = (user) => {
            console.log('🔐 Пользователь вошел в систему:', user);
            updateAuthPanel(user);
            showMessage('Добро пожаловать! Синхронизация с облаком активна.', 'success');
            
            // Скрываем уведомление о входе
            const authNotification = document.querySelector('.auth-notification');
            if (authNotification) {
                authNotification.remove();
            }
            
            // Перезагружаем задачи для синхронизации с Firestore
            loadTasks();
            updateSyncStatus('connected');
        };
        
        window.authModule.onLogoutCallback = () => {
            console.log('🔓 Пользователь вышел из системы');
            updateAuthPanel(null);
            updateSyncStatus('offline');
        };
        
        // Проверяем текущее состояние
        updateAuthPanel(window.authModule.currentUser);
        
        // Устанавливаем начальный статус синхронизации
        if (window.authModule.currentUser) {
            updateSyncStatus('connected');
        } else {
            updateSyncStatus('offline');
        }
    }
}

// Функция обновления панели аутентификации
function updateAuthPanel(user) {
    const userInfo = document.getElementById('user-info');
    const loginPrompt = document.getElementById('login-prompt');
    const userEmail = document.getElementById('user-email');
    
    if (!userInfo || !loginPrompt) return;
    
    if (user) {
        // Пользователь авторизован
        userInfo.style.display = 'flex';
        loginPrompt.style.display = 'none';
        if (userEmail) {
            userEmail.textContent = user.email || 'Пользователь';
        }
    } else {
        // Пользователь не авторизован
        userInfo.style.display = 'none';
        loginPrompt.style.display = 'flex';
    }
}

// Функция сравнения дат
function isSameDate(date1, date2) {
    if (!date1 || !date2) return false;
    return date1.getFullYear() === date2.getFullYear() &&
           date1.getMonth() === date2.getMonth() &&
           date1.getDate() === date2.getDate();
}

// Функция обновления статуса синхронизации
function updateSyncStatus(status) {
    const statusMessages = {
        'connected': '🟢 Синхронизация с облаком активна',
        'connecting': '🟡 Подключение к облаку...',
        'offline': '🔴 Работа в автономном режиме (localStorage)',
        'error': '🔴 Ошибка подключения к облаку'
    };
    
    const message = statusMessages[status] || status;
    console.log('📊 Статус синхронизации:', message);
    
    // Создаем или обновляем индикатор статуса
    let statusIndicator = document.getElementById('sync-status');
    if (!statusIndicator) {
        statusIndicator = document.createElement('div');
        statusIndicator.id = 'sync-status';
        statusIndicator.className = 'sync-status';
        
        const authPanel = document.getElementById('auth-panel');
        if (authPanel) {
            authPanel.appendChild(statusIndicator);
        }
    }
    
    statusIndicator.textContent = message;
    statusIndicator.className = `sync-status ${status}`;
}

// Функция обновления отображения выбранной даты
function updateSelectedDateDisplay() {
    const selectedDateText = document.getElementById('selectedDateText');
    if (!selectedDateText) return;
    
    const today = new Date();
    const selected = appState.selectedDate;
    
    if (isSameDate(selected, today)) {
        selectedDateText.textContent = 'Сегодня';
    } else {
        const yesterday = new Date(today);
        yesterday.setDate(today.getDate() - 1);
        
        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);
        
        if (isSameDate(selected, yesterday)) {
            selectedDateText.textContent = 'Вчера';
        } else if (isSameDate(selected, tomorrow)) {
            selectedDateText.textContent = 'Завтра';
        } else {
            // Формат: "15 сентября"
            const options = { day: 'numeric', month: 'long' };
            selectedDateText.textContent = selected.toLocaleDateString('ru-RU', options);
        }
    }
}


// Делаем функции доступными глобально
if (typeof window !== 'undefined') {
    window.addTask = addTask;
    window.toggleTask = toggleTask;
    window.deleteTask = deleteTask;
}

// Функция настройки выхода
function setupLogout() {
    const logoutBtn = document.getElementById('logout-btn');
    const loginBtn = document.getElementById('login-btn');
    
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            try {
                console.log('🚪 Попытка выхода...');
                
                if (window.authModule) {
                    const result = await window.authModule.logout();
                    
                    if (result.success) {
                        console.log('✅ Выход выполнен успешно');
                        
                        // Принудительно очищаем все состояние
                        localStorage.clear();
                        sessionStorage.clear();
                        
                        // Небольшая задержка для завершения операций
                        setTimeout(() => {
                            window.location.href = 'login.html';
                        }, 500);
                    } else {
                        console.error('❌ Ошибка выхода:', result.error);
                        // Все равно перенаправляем
                        window.location.href = 'login.html';
                    }
                } else {
                    console.warn('⚠️ AuthModule недоступен, принудительный выход');
                    // Очищаем состояние и перенаправляем
                    localStorage.clear();
                    sessionStorage.clear();
                    window.location.href = 'login.html';
                }
            } catch (error) {
                console.error('❌ Критическая ошибка выхода:', error);
                // Принудительно перенаправляем даже при ошибке
                localStorage.clear();
                sessionStorage.clear();
                window.location.href = 'login.html';
            }
        });
    }
    
    if (loginBtn) {
        loginBtn.addEventListener('click', () => {
            window.location.href = 'login.html';
        });
    }
}

// Инициализация будет вызвана из index.html после полной загрузки Firebase