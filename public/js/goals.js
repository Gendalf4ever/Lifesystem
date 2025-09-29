// Проверяем и инициализируем Firebase
let db;

// Ожидаем инициализации Firebase
const waitForFirebase = () => {
    return new Promise((resolve, reject) => {
        let attempts = 0;
        const maxAttempts = 50; // 5 секунд
        
        const checkFirebase = () => {
            attempts++;
            
            // Проверяем CONFIG
            if (!window.CONFIG) {
                console.log('⏳ Ожидаем CONFIG...');
                if (attempts < maxAttempts) {
                    setTimeout(checkFirebase, 100);
                    return;
                }
            }
            
            // Пытаемся инициализировать Firebase если CONFIG доступен
            if (window.CONFIG && !window.auth && typeof window.initializeFirebase === 'function') {
                console.log('🔄 Инициализируем Firebase из goals.js...');
                window.initializeFirebase();
            }
            
            // Проверяем готовность Firebase
            if (window.db) {
                db = window.db;
                console.log('✅ Firebase готов для goals.js');
                resolve();
            } else if (attempts >= maxAttempts) {
                console.warn('⚠️ Firebase не готов, продолжаем без него');
                reject(new Error('Firebase не инициализирован за отведенное время'));
            } else {
                setTimeout(checkFirebase, 100);
            }
        };
        
        checkFirebase();
    });
};


// DOM элементы
const goalNameInput = document.getElementById('goalName');
const goalTargetInput = document.getElementById('goalTarget');
const addGoalBtn = document.getElementById('addGoalBtn');
const goalsList = document.getElementById('goalsList');


// Валидация данных цели
function validateGoalData(name, target) {
    const errors = [];
    
    if (!name || name.length < 2) {
        errors.push('Название цели должно содержать минимум 2 символа');
    }
    
    if (name && name.length > 100) {
        errors.push('Название цели слишком длинное (максимум 100 символов)');
    }
    
    if (isNaN(target) || target <= 0) {
        errors.push('Целевая сумма должна быть положительным числом');
    }
    
    if (target > 1000000000) {
        errors.push('Целевая сумма слишком большая');
    }
    
    return errors;
}

// Показ ошибок пользователю
function showErrors(errors) {
    const errorDiv = document.createElement('div');
    errorDiv.className = 'validation-errors';
    errorDiv.innerHTML = errors.map(error => `<p class="error">${error}</p>`).join('');
    
    // Удаляем предыдущие ошибки
    const existingErrors = document.querySelector('.validation-errors');
    if (existingErrors) existingErrors.remove();
    
    // Добавляем новые ошибки
    if (goalNameInput && goalNameInput.parentNode) {
        goalNameInput.parentNode.insertBefore(errorDiv, goalNameInput);
    }
    
    setTimeout(() => errorDiv.remove(), 5000);
}

// Добавление новой цели
if (addGoalBtn) {
    addGoalBtn.addEventListener('click', async () => {
        const name = goalNameInput?.value?.trim() || '';
        const target = parseFloat(goalTargetInput?.value || '0');
        
        // Валидация
        const errors = validateGoalData(name, target);
        if (errors.length > 0) {
            showErrors(errors);
            return;
        }
        
        try {
            if (!db) {
                throw new Error('База данных недоступна');
            }
            
            await window.firestoreWS.collection('goals').add({
                name: name,
                target: target,
                saved: 0,
                createdAt: new Date().toISOString()
            });
            
            // Очищаем поля ввода
            if (goalNameInput) goalNameInput.value = '';
            if (goalTargetInput) goalTargetInput.value = '';
            
            // Уведомляем Firebase Status об изменении
            if (window.FirebaseStatusWidget) {
                window.FirebaseStatusWidget.onGoalAdded();
            }
            
            // Показываем успех
            const successDiv = document.createElement('div');
            successDiv.className = 'success-message';
            successDiv.textContent = 'Цель успешно добавлена!';
            if (goalNameInput && goalNameInput.parentNode) {
                goalNameInput.parentNode.insertBefore(successDiv, goalNameInput);
                setTimeout(() => successDiv.remove(), 3000);
            }
            
        } catch (error) {
            console.error("Ошибка при добавлении цели:", error);
            showErrors(['Не удалось добавить цель. Проверьте подключение к интернету.']);
        }
    });
}


// Основная функция удаления цели
async function deleteGoal(goalId) {
    const goalElement = document.querySelector(`.goal-item[data-id="${goalId}"]`);
    const goalName = goalElement ? goalElement.querySelector('h3').textContent : 'эту цель';
    
    if (confirm(`Вы уверены, что хотите удалить "${goalName}"?`)) {
        try {
            if (goalElement) {
                goalElement.classList.add('deleting');
                await new Promise(resolve => setTimeout(resolve, 300));
            }
            
            await window.firestoreWS.collection('goals').doc(goalId).delete();
            
            // Уведомляем Firebase Status об изменении
            if (window.FirebaseStatusWidget) {
                window.FirebaseStatusWidget.onGoalDeleted();
            }
        } catch (error) {
            console.error("Ошибка при удалении:", error);
            if (goalElement) goalElement.classList.remove('deleting');
            alert("Не удалось удалить цель");
        }
    }
}




// Безопасное экранирование HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Отображение целей
function renderGoal(goal, id) {
    if (!goalsList) {
        console.error('goalsList не найден');
        return;
    }
    
    // Валидация данных цели
    if (!goal || typeof goal !== 'object') {
        console.error('Некорректные данные цели:', goal);
        return;
    }
    
    const safeName = escapeHtml(goal.name || 'Без названия');
    const saved = parseFloat(goal.saved) || 0;
    const target = parseFloat(goal.target) || 1;
    const progress = Math.min((saved / target) * 100, 100);
    
    const goalElement = document.createElement('div');
    goalElement.className = 'goal-item';
    goalElement.dataset.id = id;
    
    goalElement.innerHTML = `
        <div class="goal-info">
            <h3>${safeName}</h3>
            <p>Накоплено: ${saved.toLocaleString()} руб. из ${target.toLocaleString()} руб.</p>
            <div class="progress-bar">
                <div class="progress" style="width: ${progress}%"></div>
            </div>
        </div>
        <div class="goal-controls">
            <input type="number" id="add-${escapeHtml(id)}" placeholder="Сумма" min="0" step="0.01">
            <button type="button" onclick="addMoney('${escapeHtml(id)}')">Добавить</button>
            <button type="button" class="delete-btn" onclick="deleteGoal('${escapeHtml(id)}')" title="Удалить цель">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ff4444" stroke-width="2">
                    <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                </svg>
            </button>
        </div>
        <div class="chart-container">
            <canvas id="chart-${escapeHtml(id)}"></canvas>
        </div>
    `;
    
    goalsList.appendChild(goalElement);
    createChart(`chart-${id}`, { saved, target });
}

// Создание круговой диаграммы
function createChart(canvasId, goal) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) {
        console.error(`Canvas с ID ${canvasId} не найден`);
        return;
    }
    
    // Проверяем доступность Chart.js
    if (typeof Chart === 'undefined') {
        console.error('Chart.js не загружен');
        canvas.style.display = 'none';
        return;
    }
    
    try {
        const ctx = canvas.getContext('2d');
        new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Накоплено', 'Осталось'],
                datasets: [{
                    data: [goal.saved, Math.max(0, goal.target - goal.saved)],
                    backgroundColor: ['#4CAF50', '#e0e0e0'],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                cutout: '70%',
                plugins: {
                    legend: {
                        display: false
                    }
                }
            }
        });
    } catch (error) {
        console.error('Ошибка создания диаграммы:', error);
        canvas.style.display = 'none';
    }
}

// Добавление денег к цели
async function addMoney(goalId) {
    const input = document.getElementById(`add-${goalId}`);
    if (!input) {
        console.error(`Поле ввода для цели ${goalId} не найдено`);
        return;
    }
    
    const amount = parseFloat(input.value);
    
    // Валидация суммы
    if (isNaN(amount) || amount <= 0) {
        alert('Введите корректную сумму больше 0');
        return;
    }
    
    if (amount > 1000000) {
        alert('Сумма слишком большая (максимум 1,000,000)');
        return;
    }
    
    try {
        if (!db) {
            throw new Error('База данных недоступна');
        }
        
        // Получаем текущие данные цели
        const goalDoc = await window.firestoreWS.collection('goals').doc(goalId).get();
        
        if (!goalDoc.exists) {
            // Если цель не найдена, создаем базовую структуру
            console.log('⚠️ Цель не найдена, создаем новую структуру');
            const newGoalData = {
                id: goalId,
                name: 'Новая цель',
                target: 1000,
                saved: amount,
                userId: window.authModule?.currentUser?.uid || 'unknown',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };
            
            await window.firestoreWS.collection('goals').doc(goalId).set(newGoalData);
            console.log('✅ Создана новая цель с начальной суммой:', amount);
            return;
        }
        
        const goalData = goalDoc.data();
        const newSaved = (goalData.saved || 0) + amount;
        
        // Обновляем цель
        await window.firestoreWS.collection('goals').doc(goalId).set({
            ...goalData,
            saved: Math.min(newSaved, goalData.target),
            updatedAt: new Date().toISOString()
        });
        
        input.value = '';
        
        // Уведомляем Firebase Status об изменении
        if (window.FirebaseStatusWidget) {
            window.FirebaseStatusWidget.onGoalUpdated();
        }
        
        // Показываем уведомление об успехе
        const notification = document.createElement('div');
        notification.className = 'money-added-notification';
        notification.textContent = `+${amount} руб. добавлено!`;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #4CAF50;
            color: white;
            padding: 10px 20px;
            border-radius: 5px;
            z-index: 1000;
        `;
        document.body.appendChild(notification);
        setTimeout(() => notification.remove(), 3000);
        
    } catch (error) {
        console.error("Ошибка при добавлении средств:", error);
        alert(`Ошибка: ${error.message || 'Не удалось добавить средства'}`);
    }
}

// Дублированная функция удалена - используется основная функция deleteGoal выше

// Инициализация приложения
document.addEventListener('DOMContentLoaded', async () => {
    console.log('🚀 Инициализация goals.js...');
    
    try {
        await waitForFirebase();
        console.log('✅ Firebase инициализирован для goals.js');
        
        // Режим реального времени через WebSocket прокси
        if (window.firestoreWS) {
            try {
                // Загружаем цели через WebSocket прокси
                const snapshot = await window.firestoreWS.collection('goals').get();
                
                if (goalsList) {
                    goalsList.innerHTML = '';
                    snapshot.docs.forEach((doc) => {
                        renderGoal(doc.data(), doc.id);
                    });
                }
                
                const method = window.FirebaseWS && window.FirebaseWS.getConnectionStatus() ? 'WebSocket' : 'Firebase Direct';
                console.log(`📊 Цели загружены через ${method}:`, snapshot.docs.length);
                
                // Подписываемся на изменения
                window.firestoreWS.collection('goals').onSnapshot((snapshot) => {
                    if (goalsList && snapshot.docs) {
                        goalsList.innerHTML = '';
                        snapshot.docs.forEach((doc) => {
                            renderGoal(doc.data(), doc.id);
                        });
                        console.log('🔄 Цели обновлены в реальном времени:', snapshot.docs.length);
                    }
                });
                
            } catch (error) {
                console.error("❌ Ошибка при загрузке целей:", error);
                if (goalsList) {
                    goalsList.innerHTML = '<div class="error">Ошибка загрузки целей. Проверьте подключение.</div>';
                }
            }
        } else {
            console.warn('⚠️ Firebase недоступен, используем localStorage');
            if (goalsList) {
                goalsList.innerHTML = '<div class="info">Работаем в автономном режиме. Войдите для синхронизации.</div>';
            }
        }
            
    } catch (error) {
        console.error('❌ Ошибка инициализации Firebase:', error);
        console.log('📱 Переходим в автономный режим');
        if (goalsList) {
            goalsList.innerHTML = '<div class="warning">Автономный режим. Войдите в систему для синхронизации целей.</div>';
        }
    }
});