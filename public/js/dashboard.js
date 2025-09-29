// Инициализация грида
let grid = null;

document.addEventListener('DOMContentLoaded', async () => {
    // Ждем инициализации CONFIG
    const waitForConfig = () => {
        if (typeof window.CONFIG !== 'undefined') {
            console.log('✅ CONFIG готов для dashboard');
            initializeDashboard();
        } else {
            console.log('⏳ Ожидаем CONFIG...');
            setTimeout(waitForConfig, 50);
        }
    };
    
    waitForConfig();
});

function initializeDashboard() {
    // Инициализация сетки
    grid = GridStack.init({
        cellHeight: 80,
        minRow: 1,
        margin: 10,
        float: true,
        removable: true,
        removeTimeout: 100
    });
    
    loadLayout();
    
    // Инициализация обработчиков для существующих виджетов
    document.querySelectorAll('.weather-widget').forEach(widget => {
        WeatherWidget.init(widget.closest('.grid-stack-item').getAttribute('gs-id'));
    });
}

// Модуль управления виджетами
const WidgetManager = {
    add: function(type) {
        const widgetId = `widget-${Date.now()}`;
        const widgetConfig = WidgetManager.getWidgetConfig(type, widgetId);
        
        const widgetHtml = `
        <div class="grid-stack-item" gs-w="4" gs-h="3" gs-id="${widgetId}">
            <div class="grid-stack-item-content widget">
                <div class="widget-header">
                    <h3 class="widget-title">${widgetConfig.title}</h3>
                    <button class="widget-close" onclick="WidgetManager.remove('${widgetId}')">×</button>
                </div>
                ${widgetConfig.content}
            </div>
        </div>`;
        
        const widgetEl = document.createElement('div');
        widgetEl.innerHTML = widgetHtml;
        grid.addWidget(widgetEl.firstElementChild);
        
        // Инициализация виджета
        if (type === 'weather') {
            WeatherWidget.init(widgetId);
        } else if (type === 'tasks') {
            TaskWidget.loadTasks(widgetId);
        } else if (type === 'savings') {
            SavingsWidget.loadSavings(widgetId);
        }
    },
    
    remove: function(id) {
        const el = document.querySelector(`[gs-id="${id}"]`);
        if (el) grid.removeWidget(el);
    },
    
    getWidgetConfig: function(type, widgetId) {
        const widgets = {
            weather: {
                title: 'Погода',
                content: `
                    <div class="weather-widget">
                        <div class="weather-controls">
                            <input type="text" placeholder="Город" class="weather-city" value="Санкт-Петербург">
                            <button class="weather-update-btn" onclick="WeatherWidget.update('${widgetId}')">Обновить</button>
                        </div>
                        <div class="weather-current">
                            <h2 class="weather-city-name">Санкт-Петербург</h2>
                            <div class="weather-main">
                                <img class="weather-icon" src="" alt="Погода">
                                <div class="weather-temp">--°C</div>
                            </div>
                            <div class="weather-description">--</div>
                            <div class="weather-details">
                                <div>Влажность: <span class="weather-humidity">--</span>%</div>
                                <div>Ветер: <span class="weather-wind">--</span> м/с</div>
                            </div>
                        </div>
                        <div class="weather-forecast"></div>
                    </div>`
            },
            tasks: {
                title: 'Задачи',
                content: `
                    <div class="task-widget">
                        <input type="text" placeholder="Новая задача">
                        <button onclick="TaskWidget.addTask('${widgetId}')">Добавить</button>
                        <ul class="task-list"></ul>
                    </div>`
            },
            calendar: {
                title: 'Календарь',
                content: `
                    <div class="calendar-widget">
                        <div class="calendar-header">
                            <button class="prev-month">‹</button>
                            <h4 class="month-title"></h4>
                            <button class="next-month">›</button>
                        </div>
                        <div class="calendar-grid"></div>
                    </div>`
            },
            activity: {
                title: 'Активность',
                content: `
                    <div class="activity-widget">
                        <div class="steps">Шаги: <span>0</span></div>
                        <div class="heart-rate">Пульс: <span>—</span></div>
                    </div>`
            },
            savings: {
                title: 'Накопления',
                content: `
                    <div class="savings-widget">
                        <div class="savings-summary">
                            <div class="total-saved">
                                <span class="amount">0 ₽</span>
                                <span class="label">Накоплено</span>
                            </div>
                            <div class="monthly-goal">
                                <span class="amount">10,000 ₽</span>
                                <span class="label">Цель на месяц</span>
                            </div>
                        </div>
                        <div class="savings-progress">
                            <div class="progress-bar">
                                <div class="progress-fill" style="width: 0%"></div>
                            </div>
                            <span class="progress-text">0% от цели</span>
                        </div>
                        <div class="savings-actions">
                            <button onclick="SavingsWidget.addSaving('${widgetId}')">+ Добавить</button>
                        </div>
                    </div>`
            }
        };
        
        return widgets[type] || { title: 'Новый виджет', content: '' };
    }
};

// Модуль виджета погоды
const WeatherWidget = {
    init: function(widgetId) {
        const widget = document.querySelector(`[gs-id="${widgetId}"]`);
        const cityInput = widget.querySelector('.weather-city');
        
        cityInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.update(widgetId);
        });
        
        this.update(widgetId);
    },
    
    update: async function(widgetId) {
        const widget = document.querySelector(`[gs-id="${widgetId}"]`);
        const cityInput = widget.querySelector('.weather-city');
        const city = cityInput.value.trim();
        
        if (!city) {
            alert('Введите название города');
            return;
        }
        
        try {
            widget.querySelector('.weather-temp').textContent = '...';
            
            // Проверяем доступность CONFIG
            if (!window.CONFIG || !window.CONFIG.WEATHER_API_KEY) {
                throw new Error('API ключ погоды недоступен');
            }
            
            // Используем API ключ из конфига
            const currentResponse = await fetch(
                `https://api.openweathermap.org/data/2.5/weather?q=${city}&units=metric&lang=ru&appid=${window.CONFIG.WEATHER_API_KEY}`
            );
            
            if (!currentResponse.ok) throw new Error('Город не найден');
            
            const currentData = await currentResponse.json();
            this.displayCurrentWeather(widget, currentData);
            
            const forecastResponse = await fetch(
                `https://api.openweathermap.org/data/2.5/forecast?q=${city}&units=metric&lang=ru&appid=${window.CONFIG.WEATHER_API_KEY}`
            );
            
            const forecastData = await forecastResponse.json();
            this.displayForecast(widget, forecastData);
            
        } catch (error) {
            console.error('Ошибка получения погоды:', error);
            this.showError(widget);
        }
    },
    
    displayCurrentWeather: function(widget, data) {
        widget.querySelector('.weather-city-name').textContent = data.name;
        widget.querySelector('.weather-temp').textContent = `${Math.round(data.main.temp)}°C`;
        widget.querySelector('.weather-description').textContent = data.weather[0].description;
        widget.querySelector('.weather-humidity').textContent = data.main.humidity;
        widget.querySelector('.weather-wind').textContent = data.wind.speed.toFixed(1);
        
        const iconCode = data.weather[0].icon;
        const iconElement = widget.querySelector('.weather-icon');
        iconElement.src = `https://openweathermap.org/img/wn/${iconCode}@2x.png`;
        iconElement.alt = data.weather[0].main;
        
        // Обновляем значение в поле ввода
        widget.querySelector('.weather-city').value = data.name;
    },
    
    displayForecast: function(widget, data) {
        const forecastContainer = widget.querySelector('.weather-forecast');
        forecastContainer.innerHTML = '';
        
        // Группируем прогноз по дням
        const dailyForecast = {};
        data.list.forEach(item => {
            const date = new Date(item.dt * 1000);
            const dateStr = date.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric' });
            
            if (!dailyForecast[dateStr]) {
                dailyForecast[dateStr] = {
                    temp: [],
                    icon: item.weather[0].icon,
                    description: item.weather[0].description
                };
            }
            dailyForecast[dateStr].temp.push(item.main.temp);
        });
        
        // Отображаем прогноз
        Object.entries(dailyForecast).slice(0, 5).forEach(([day, forecast]) => {
            const avgTemp = Math.round(forecast.temp.reduce((a, b) => a + b) / forecast.temp.length);
            
            const dayElement = document.createElement('div');
            dayElement.className = 'forecast-day';
            dayElement.innerHTML = `
                <div><strong>${day}</strong></div>
                <img src="https://openweathermap.org/img/wn/${forecast.icon}.png" alt="${forecast.description}">
                <div>${avgTemp}°C</div>
                <div class="forecast-desc">${forecast.description}</div>
            `;
            
            forecastContainer.appendChild(dayElement);
        });
    },
    
    showError: function(widget) {
        widget.querySelector('.weather-city-name').textContent = 'Ошибка';
        widget.querySelector('.weather-temp').textContent = '--';
        alert('Не удалось получить данные о погоде. Проверьте название города.');
    }
};

// Виджет задач
const TaskWidget = {
    addTask: function(widgetId) {
        const widget = document.querySelector(`[gs-id="${widgetId}"]`);
        if (!widget) return;
        
        const input = widget.querySelector('input[type="text"]');
        const taskText = input.value.trim();
        
        if (!taskText) {
            alert('Введите текст задачи');
            return;
        }
        
        const taskList = widget.querySelector('.task-list');
        const taskItem = document.createElement('li');
        taskItem.innerHTML = `
            <span class="task-text">${taskText}</span>
            <button onclick="TaskWidget.removeTask(this)" class="remove-task">×</button>
        `;
        
        taskList.appendChild(taskItem);
        input.value = '';
        
        // Сохраняем задачи в localStorage
        this.saveTasks(widgetId);
    },
    
    removeTask: function(button) {
        const taskItem = button.parentElement;
        const widget = taskItem.closest('.grid-stack-item');
        taskItem.remove();
        
        // Сохраняем задачи в localStorage
        if (widget) {
            const widgetId = widget.getAttribute('gs-id');
            this.saveTasks(widgetId);
        }
    },
    
    saveTasks: function(widgetId) {
        const widget = document.querySelector(`[gs-id="${widgetId}"]`);
        if (!widget) return;
        
        const tasks = [];
        widget.querySelectorAll('.task-text').forEach(taskElement => {
            tasks.push(taskElement.textContent);
        });
        
        localStorage.setItem(`tasks-${widgetId}`, JSON.stringify(tasks));
    },
    
    loadTasks: function(widgetId) {
        const saved = localStorage.getItem(`tasks-${widgetId}`);
        if (!saved) return;
        
        const tasks = JSON.parse(saved);
        const widget = document.querySelector(`[gs-id="${widgetId}"]`);
        if (!widget) return;
        
        const taskList = widget.querySelector('.task-list');
        tasks.forEach(taskText => {
            const taskItem = document.createElement('li');
            taskItem.innerHTML = `
                <span class="task-text">${taskText}</span>
                <button onclick="TaskWidget.removeTask(this)" class="remove-task">×</button>
            `;
            taskList.appendChild(taskItem);
        });
    }
};

// Виджет накоплений
const SavingsWidget = {
    addSaving: function(widgetId) {
        const amount = prompt('Введите сумму накопления:');
        if (!amount || isNaN(amount)) {
            alert('Введите корректную сумму');
            return;
        }
        
        const widget = document.querySelector(`[gs-id="${widgetId}"]`);
        if (!widget) return;
        
        // Получаем текущие накопления
        const currentAmount = this.getCurrentSavings(widgetId);
        const newAmount = currentAmount + parseFloat(amount);
        
        // Обновляем отображение
        this.updateDisplay(widget, newAmount);
        
        // Сохраняем в localStorage
        this.saveSavings(widgetId, newAmount);
    },
    
    getCurrentSavings: function(widgetId) {
        const saved = localStorage.getItem(`savings-${widgetId}`);
        return saved ? parseFloat(saved) : 0;
    },
    
    saveSavings: function(widgetId, amount) {
        localStorage.setItem(`savings-${widgetId}`, amount.toString());
    },
    
    loadSavings: function(widgetId) {
        const widget = document.querySelector(`[gs-id="${widgetId}"]`);
        if (!widget) return;
        
        const amount = this.getCurrentSavings(widgetId);
        this.updateDisplay(widget, amount);
    },
    
    updateDisplay: function(widget, amount) {
        const totalElement = widget.querySelector('.total-saved .amount');
        const goalAmount = 10000; // Цель по умолчанию
        const progress = Math.min((amount / goalAmount) * 100, 100);
        
        totalElement.textContent = `${amount.toLocaleString('ru-RU')} ₽`;
        
        const progressFill = widget.querySelector('.progress-fill');
        const progressText = widget.querySelector('.progress-text');
        
        progressFill.style.width = `${progress}%`;
        progressText.textContent = `${Math.round(progress)}% от цели`;
    }
};

// Управление layout
const LayoutManager = {
    save: function() {
        const layout = grid.save();
        localStorage.setItem('dashboardLayout', JSON.stringify(layout));
        alert('Расположение сохранено!');
    },
    
    load: function() {
        const savedLayout = localStorage.getItem('dashboardLayout');
        if (savedLayout) {
            grid.load(JSON.parse(savedLayout));
        } else {
            // Добавляем виджеты по умолчанию
            WidgetManager.add('weather');
            WidgetManager.add('tasks');
        }
    },
    
    reset: function() {
        if (confirm('Сбросить расположение виджетов?')) {
            localStorage.removeItem('dashboardLayout');
            location.reload();
        }
    }
};

// Глобальные функции для вызова из HTML
window.addWidget = WidgetManager.add;
window.removeWidget = WidgetManager.remove;
window.saveLayout = LayoutManager.save;
window.loadLayout = LayoutManager.load;
window.resetLayout = LayoutManager.reset;
window.updateWeather = WeatherWidget.update;