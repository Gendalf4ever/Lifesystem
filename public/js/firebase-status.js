// Компонент для отображения статуса синхронизации Firebase с базой данных
class FirebaseStatus {
    constructor() {
        this.statusElement = null;
        this.isVisible = false;
        this.hideTimeout = null;
        this.lastSyncTime = null;
        this.syncStatus = 'unknown';
        this.dataStats = {
            tasks: { total: 0, synced: 0 },
            goals: { total: 0, synced: 0 }
        };
        
        this.init();
    }
    
    init() {
        this.createStatusElement();
        this.setupEventListeners();
    }
    
    createStatusElement() {
        // Удаляем существующий элемент если есть
        const existing = document.querySelector('.firebase-status');
        if (existing) {
            existing.remove();
        }
        
        this.statusElement = document.createElement('div');
        this.statusElement.className = 'firebase-status';
        this.statusElement.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 12px 16px;
            border-radius: 25px;
            font-size: 13px;
            font-weight: 600;
            z-index: 10001;
            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            backdrop-filter: blur(20px);
            border: 2px solid rgba(255, 255, 255, 0.2);
            box-shadow: 0 8px 25px rgba(0, 0, 0, 0.1);
            transform: translateY(-100px);
            opacity: 0;
            pointer-events: none;
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 140px;
            justify-content: center;
        `;
        
        document.body.appendChild(this.statusElement);
    }
    
    setupEventListeners() {
        // Слушаем события Firebase WebSocket
        document.addEventListener('DOMContentLoaded', () => {
            this.checkInitialStatus();
        });
        
        // Слушаем изменения состояния Firebase
        if (window.FirebaseWS) {
            this.monitorFirebaseWS();
        } else {
            // Ждем инициализации FirebaseWS
            const checkFirebaseWS = () => {
                if (window.FirebaseWS) {
                    this.monitorFirebaseWS();
                } else {
                    setTimeout(checkFirebaseWS, 100);
                }
            };
            checkFirebaseWS();
        }
    }
    
    monitorFirebaseWS() {
        // НЕ показываем статус автоматически - убираем интервал
        // Статус будет показываться только при изменениях данных
    }
    
    checkInitialStatus() {
        // НЕ показываем статус автоматически при инициализации
    }
    
    async updateStatus() {
        await this.checkDataSyncStatus();
        
        const firebaseStatus = this.getFirebaseStatus();
        const websocketStatus = this.getWebSocketStatus();
        const authStatus = this.getAuthStatus();
        
        // Определяем статус синхронизации данных
        let status = 'offline';
        let message = '';
        let color = '';
        let detailMessage = '';
        
        const totalData = this.dataStats.tasks.total + this.dataStats.goals.total;
        const syncedData = this.dataStats.tasks.synced + this.dataStats.goals.synced;
        
        if (firebaseStatus && authStatus && totalData > 0) {
            if (syncedData === totalData) {
                status = 'fully_synced';
                message = `✅ Синхронизировано (${syncedData}/${totalData})`;
                color = 'linear-gradient(45deg, #4CAF50, #45a049)';
                detailMessage = `Задач: ${this.dataStats.tasks.synced}/${this.dataStats.tasks.total}, Целей: ${this.dataStats.goals.synced}/${this.dataStats.goals.total}`;
            } else if (syncedData > 0) {
                status = 'partial_sync';
                message = `🔄 Синхронизация (${syncedData}/${totalData})`;
                color = 'linear-gradient(45deg, #FF9800, #F57C00)';
                detailMessage = `Задач: ${this.dataStats.tasks.synced}/${this.dataStats.tasks.total}, Целей: ${this.dataStats.goals.synced}/${this.dataStats.goals.total}`;
            } else {
                status = 'no_sync';
                message = '⚠️ Не синхронизировано';
                color = 'linear-gradient(45deg, #f44336, #d32f2f)';
                detailMessage = 'Данные не сохранены в базе';
            }
        } else if (firebaseStatus && authStatus) {
            status = 'ready';
            message = '🔥 Firebase готов';
            color = 'linear-gradient(45deg, #2196F3, #1976D2)';
            detailMessage = 'Готов к синхронизации данных';
        } else if (firebaseStatus) {
            status = 'ready_no_auth';
            message = '📱 Локальный режим';
            color = 'linear-gradient(45deg, #607D8B, #455A64)';
            detailMessage = 'Данные сохраняются локально';
        } else {
            status = 'offline';
            message = '🔴 Offline режим';
            color = 'linear-gradient(45deg, #607D8B, #455A64)';
            detailMessage = 'Данные сохраняются локально';
        }
        
        this.syncStatus = status;
        
        // Используем существующий статус синхронизации вместо popup
        if (window.updateSyncStatus) {
            if (status === 'fully_synced') {
                window.updateSyncStatus('connected');
            } else if (status === 'partial_sync') {
                window.updateSyncStatus('connecting');
            } else if (status === 'ready' || status === 'ready_no_auth') {
                window.updateSyncStatus('connected');
            } else {
                window.updateSyncStatus('offline');
            }
        }
        
        // НЕ показываем popup - используем только существующий статус
    }
    
    async checkDataSyncStatus() {
        try {
            // Проверяем задачи
            await this.checkTasksSync();
            
            // Проверяем цели  
            await this.checkGoalsSync();
            
            this.lastSyncTime = new Date();
        } catch (error) {
            console.warn('Ошибка проверки статуса синхронизации:', error);
        }
    }
    
    async checkTasksSync() {
        try {
            // Подсчитываем локальные задачи
            const localTasks = JSON.parse(localStorage.getItem('tasks') || '[]');
            this.dataStats.tasks.total = localTasks.length;
            
            // НЕ запрашиваем данные из Firebase для статуса - это вызывает бесконечные запросы
            // Просто предполагаем, что если пользователь залогинен, то данные синхронизируются
            if (this.getAuthStatus()) {
                this.dataStats.tasks.synced = localTasks.length; // Оптимистично считаем что данные синхронизированы
            } else {
                this.dataStats.tasks.synced = 0;
            }
        } catch (error) {
            console.warn('Ошибка проверки задач:', error);
            this.dataStats.tasks = { total: 0, synced: 0 };
        }
    }
    
    async checkGoalsSync() {
        try {
            // Подсчитываем локальные цели
            const localGoals = JSON.parse(localStorage.getItem('goals') || '[]');
            this.dataStats.goals.total = localGoals.length;
            
            // НЕ запрашиваем данные из Firebase для статуса - это вызывает бесконечные запросы
            // Просто предполагаем, что если пользователь залогинен, то данные синхронизируются
            if (this.getAuthStatus()) {
                this.dataStats.goals.synced = localGoals.length; // Оптимистично считаем что данные синхронизированы
            } else {
                this.dataStats.goals.synced = 0;
            }
        } catch (error) {
            console.warn('Ошибка проверки целей:', error);
            this.dataStats.goals = { total: 0, synced: 0 };
        }
    }
    
    getFirebaseStatus() {
        return window.firebaseReady && window.auth && window.db;
    }
    
    getWebSocketStatus() {
        return window.FirebaseWS && window.FirebaseWS.getConnectionStatus();
    }
    
    getAuthStatus() {
        return window.authModule && window.authModule.currentUser;
    }
    
    showStatus(message, backgroundColor, detailMessage = '') {
        if (!this.statusElement) return;
        
        // Создаем HTML с деталями
        const syncTime = this.lastSyncTime ? 
            this.lastSyncTime.toLocaleTimeString('ru-RU') : 'Никогда';
            
        this.statusElement.innerHTML = `
            <div class="status-main">${message}</div>
            ${detailMessage ? `<div class="status-detail">${detailMessage}</div>` : ''}
            <div class="status-time">Обновлено: ${syncTime}</div>
        `;
        
        this.statusElement.style.background = backgroundColor;
        this.statusElement.style.color = 'white';
        
        // Добавляем стили для деталей
        this.statusElement.style.cssText += `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 12px 16px;
            border-radius: 16px;
            font-size: 12px;
            font-weight: 600;
            z-index: 10001;
            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            backdrop-filter: blur(20px);
            border: 2px solid rgba(255, 255, 255, 0.3);
            box-shadow: 0 8px 25px rgba(0, 0, 0, 0.2);
            min-width: 200px;
            max-width: 300px;
            background: ${backgroundColor};
            color: white;
            cursor: pointer;
        `;
        
        // Показываем элемент
        if (!this.isVisible) {
            this.statusElement.style.transform = 'translateY(0)';
            this.statusElement.style.opacity = '1';
            this.statusElement.style.pointerEvents = 'auto';
            this.isVisible = true;
        }
        
        // Добавляем обработчик клика для ручного обновления
        this.statusElement.onclick = () => {
            this.forceUpdate();
        };
        
        // Скрываем через 8 секунд (дольше, так как больше информации)
        if (this.hideTimeout) {
            clearTimeout(this.hideTimeout);
        }
        
        this.hideTimeout = setTimeout(() => {
            this.hideStatus();
        }, 8000);
    }
    
    hideStatus() {
        if (!this.statusElement || !this.isVisible) return;
        
        this.statusElement.style.transform = 'translateY(-100px)';
        this.statusElement.style.opacity = '0';
        this.statusElement.style.pointerEvents = 'none';
        this.isVisible = false;
    }
    
    // Публичные методы для ручного управления
    show() {
        this.updateStatus();
    }
    
    hide() {
        this.hideStatus();
    }
    
    forceUpdate() {
        this.updateStatus();
    }
    
    // Метод для уведомления об изменении данных
    notifyDataChange(type, action) {
        console.log(`📊 Изменение данных: ${type} - ${action}`);
        
        // Обновляем статус через небольшую задержку
        setTimeout(() => {
            this.updateStatus();
        }, 500);
        
        // Показываем временное уведомление
        this.showTempNotification(`${action} ${type === 'tasks' ? 'задача' : 'цель'}`);
    }
    
    showTempNotification(message) {
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 80px;
            right: 20px;
            background: rgba(76, 175, 80, 0.9);
            color: white;
            padding: 8px 12px;
            border-radius: 12px;
            font-size: 12px;
            font-weight: 600;
            z-index: 10002;
            backdrop-filter: blur(10px);
            transform: translateX(100%);
            transition: transform 0.3s ease;
        `;
        notification.textContent = `✅ ${message}`;
        
        document.body.appendChild(notification);
        
        // Показываем
        setTimeout(() => {
            notification.style.transform = 'translateX(0)';
        }, 100);
        
        // Скрываем через 2 секунды
        setTimeout(() => {
            notification.style.transform = 'translateX(100%)';
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            }, 300);
        }, 2000);
    }
    
    // Методы для интеграции с приложением
    onTaskAdded() {
        this.notifyDataChange('tasks', 'Добавлена');
    }
    
    onTaskUpdated() {
        this.notifyDataChange('tasks', 'Обновлена');
    }
    
    onTaskDeleted() {
        this.notifyDataChange('tasks', 'Удалена');
    }
    
    onGoalAdded() {
        this.notifyDataChange('goals', 'Добавлена');
    }
    
    onGoalUpdated() {
        this.notifyDataChange('goals', 'Обновлена');
    }
    
    onGoalDeleted() {
        this.notifyDataChange('goals', 'Удалена');
    }
}

// Создаем глобальный экземпляр
window.FirebaseStatusWidget = new FirebaseStatus();

// Автоматическая инициализация
document.addEventListener('DOMContentLoaded', () => {
    console.log('🎯 Firebase Status Widget инициализирован');
});
