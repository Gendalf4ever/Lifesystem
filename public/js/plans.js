// Система иерархических задач
let TaskHierarchy = {
    tasks: [],
    currentEditId: null,
    
    init() {
        this.loadTasks();
        this.setupEventListeners();
        this.renderTasks();
    },
    
    setupEventListeners() {
        document.getElementById('addMainTaskBtn')?.addEventListener('click', () => {
            this.showTaskDialog();
        });
        
        // Обработчик кликов для делегирования событий
        document.getElementById('tasksContainer')?.addEventListener('click', (e) => {
            const taskId = e.target.closest('[data-task-id]')?.dataset.taskId;
            if (!taskId) return;
            
            if (e.target.classList.contains('add-subtask-btn')) {
                this.showTaskDialog(taskId);
            } else if (e.target.classList.contains('edit-task-btn')) {
                this.editTask(taskId);
            } else if (e.target.classList.contains('delete-task-btn')) {
                this.deleteTask(taskId);
            } else if (e.target.classList.contains('toggle-complete-btn')) {
                this.toggleTaskComplete(taskId);
            } else if (e.target.classList.contains('toggle-expand-btn')) {
                this.toggleTaskExpand(taskId);
            }
        });
    },
    
    async loadTasks() {
        try {
            if (window.firestoreWS && window.authModule?.currentUser) {
                const snapshot = await window.firestoreWS.collection('hierarchical_tasks').get();
                if (snapshot.docs) {
                    this.tasks = snapshot.docs.map(doc => ({
                        id: doc.id,
                        ...doc.data()
                    }));
                    console.log('📊 Иерархические задачи загружены из Firebase:', this.tasks.length);
                    return;
                }
            }
        } catch (error) {
            console.warn('Ошибка загрузки из Firebase, используем localStorage:', error);
        }
        
        // Fallback к localStorage
        const saved = localStorage.getItem('hierarchicalTasks');
        if (saved) {
            this.tasks = JSON.parse(saved);
            console.log('📱 Иерархические задачи загружены из localStorage');
        } else {
            // Создаем примеры задач при первом запуске
            this.tasks = [
                {
                    id: this.generateId(),
                    title: 'Здоровье',
                    description: 'Поддержание и улучшение физического и психического здоровья',
                    priority: 90,
                    completed: false,
                    expanded: true,
                    parentId: null,
                    createdAt: new Date().toISOString(),
                    subtasks: [
                        {
                            id: this.generateId(),
                            title: 'Стоматология',
                            description: 'Регулярные визиты к стоматологу',
                            priority: 95,
                            completed: false,
                            expanded: false,
                            subtasks: []
                        },
                        {
                            id: this.generateId(),
                            title: 'Физические упражнения',
                            description: 'Ежедневная физическая активность',
                            priority: 70,
                            completed: false,
                            expanded: false,
                            subtasks: [
                                {
                                    id: this.generateId(),
                                    title: 'Отжимания каждый день',
                                    description: '30 отжиманий утром',
                                    priority: 60,
                                    completed: false,
                                    expanded: false,
                                    subtasks: []
                                }
                            ]
                        }
                    ]
                }
            ];
        }
    },
    
    async saveTasks() {
        try {
            if (window.firestoreWS && window.authModule?.currentUser) {
                // Сохраняем каждую задачу как отдельный документ
                for (const task of this.tasks) {
                    await this.saveTaskRecursively(task);
                }
                console.log('💾 Иерархические задачи сохранены в Firebase');
            }
        } catch (error) {
            console.warn('Ошибка сохранения в Firebase, используем localStorage:', error);
        }
        
        // Всегда сохраняем в localStorage как fallback
        localStorage.setItem('hierarchicalTasks', JSON.stringify(this.tasks));
        console.log('💾 Иерархические задачи сохранены в localStorage');
    },
    
    async saveTaskRecursively(task, parentPath = '') {
        const taskPath = parentPath ? `${parentPath}.${task.id}` : task.id;
        
        // Создаем плоскую версию задачи для Firebase
        const flatTask = {
            id: task.id,
            title: task.title,
            description: task.description,
            priority: task.priority,
            completed: task.completed,
            expanded: task.expanded,
            parentId: task.parentId || null,
            path: taskPath,
            createdAt: task.createdAt,
            updatedAt: new Date().toISOString(),
            userId: window.authModule.currentUser.uid
        };
        
        await window.firestoreWS.collection('hierarchical_tasks').doc(task.id).set(flatTask);
        
        // Рекурсивно сохраняем подзадачи
        if (task.subtasks) {
            for (const subtask of task.subtasks) {
                subtask.parentId = task.id;
                await this.saveTaskRecursively(subtask, taskPath);
            }
        }
    },
    
    renderTasks() {
        const container = document.getElementById('tasksContainer');
        if (!container) return;
        
        container.innerHTML = '';
        
        if (this.tasks.length === 0) {
            container.innerHTML = `
                <div class="unified-card">
                    <p>Пока нет задач. Создайте первую главную задачу!</p>
                </div>
            `;
            return;
        }
        
        // Сортируем задачи по приоритету (по убыванию - высокий приоритет сверху)
        const sortedTasks = [...this.tasks].sort((a, b) => b.priority - a.priority);
        
        sortedTasks.forEach(task => {
            const taskElement = this.createTaskElement(task, 0);
            container.appendChild(taskElement);
        });
    },
    
    createTaskElement(task, level = 0) {
        const taskDiv = document.createElement('div');
        taskDiv.className = 'task-item';
        taskDiv.dataset.taskId = task.id;
        taskDiv.style.marginLeft = `${level * 30}px`;
        
        const priorityClass = this.getPriorityClass(task.priority);
        const completedClass = task.completed ? 'completed' : '';
        const expandedClass = task.expanded ? 'expanded' : '';
        
        const hasSubtasks = task.subtasks && task.subtasks.length > 0;
        const expandIcon = hasSubtasks ? (task.expanded ? '▼' : '▶') : '';
        
        taskDiv.innerHTML = `
            <div class="task-header ${priorityClass} ${completedClass}">
                <div class="task-expand">
                    ${hasSubtasks ? `<button class="toggle-expand-btn">${expandIcon}</button>` : '<span class="no-expand">•</span>'}
                </div>
                <div class="task-content">
                    <div class="task-title">${task.title}</div>
                    <div class="task-description">${task.description}</div>
                    <div class="task-meta">
                        <span class="priority-badge ${priorityClass}">
                            <span class="priority-number">${task.priority}</span>
                            <span class="priority-text">${this.getPriorityText(task.priority)}</span>
                        </span>
                        ${task.completed ? '<span class="completed-badge">Выполнено</span>' : ''}
                        </div>
                    </div>
                <div class="task-actions">
                    <button class="task-btn add-subtask-btn" title="Добавить подзадачу">+</button>
                    <button class="task-btn edit-task-btn" title="Редактировать">✎</button>
                    <button class="task-btn toggle-complete-btn" title="${task.completed ? 'Отметить как невыполненное' : 'Отметить как выполненное'}">
                        ${task.completed ? '↶' : '✓'}
                    </button>
                    <button class="task-btn delete-task-btn" title="Удалить">×</button>
                </div>
                </div>
            `;
            
        // Добавляем подзадачи если они есть и задача развернута
        if (hasSubtasks && task.expanded) {
            const subtasksContainer = document.createElement('div');
            subtasksContainer.className = 'subtasks-container';
            
            // Сортируем подзадачи по приоритету
            const sortedSubtasks = [...task.subtasks].sort((a, b) => b.priority - a.priority);
            
            sortedSubtasks.forEach(subtask => {
                const subtaskElement = this.createTaskElement(subtask, level + 1);
                subtasksContainer.appendChild(subtaskElement);
            });
            
            taskDiv.appendChild(subtasksContainer);
        }
        
        return taskDiv;
    },
    
    getPriorityText(priority) {
        const numPriority = Number(priority);
        if (numPriority >= 90) return 'Критический';
        if (numPriority >= 70) return 'Высокий';
        if (numPriority >= 40) return 'Средний';
        return 'Низкий';
    },
    
    getPriorityClass(priority) {
        const numPriority = Number(priority);
        if (numPriority >= 90) return 'priority-critical';
        if (numPriority >= 70) return 'priority-high';
        if (numPriority >= 40) return 'priority-medium';
        return 'priority-low';
    },
    
    showTaskDialog(parentId = null) {
        const isEdit = this.currentEditId !== null;
        const task = isEdit ? this.findTaskById(this.currentEditId) : null;
        
        const dialog = document.createElement('div');
        dialog.className = 'task-dialog-overlay';
        dialog.innerHTML = `
            <div class="task-dialog">
                <h3>${isEdit ? 'Редактировать задачу' : (parentId ? 'Добавить подзадачу' : 'Добавить главную задачу')}</h3>
                <form id="taskForm">
                    <div class="form-group">
                        <label for="taskTitle">Название задачи:</label>
                        <input type="text" id="taskTitle" value="${task?.title || ''}" required>
                    </div>
                    <div class="form-group">
                        <label for="taskDescription">Описание:</label>
                        <textarea id="taskDescription" rows="3">${task?.description || ''}</textarea>
                    </div>
                    <div class="form-group">
                        <label for="taskPriority">Приоритет (0-100):</label>
                        <div class="priority-input-container">
                            <input type="number" id="taskPriority" min="0" max="100" value="${task?.priority || 50}" required>
                            <div class="priority-indicator">
                                <span id="priorityText">${this.getPriorityText(task?.priority || 50)}</span>
                            </div>
                        </div>
                        <div class="priority-scale">
                            <div class="scale-item">
                                <span class="scale-range">0-39</span>
                                <span class="scale-label priority-low">Низкий</span>
                            </div>
                            <div class="scale-item">
                                <span class="scale-range">40-69</span>
                                <span class="scale-label priority-medium">Средний</span>
                            </div>
                            <div class="scale-item">
                                <span class="scale-range">70-89</span>
                                <span class="scale-label priority-high">Высокий</span>
                            </div>
                            <div class="scale-item">
                                <span class="scale-range">90-100</span>
                                <span class="scale-label priority-critical">Критический</span>
                            </div>
                        </div>
                    </div>
                    <div class="form-actions">
                        <button type="submit" class="unified-btn">${isEdit ? 'Сохранить' : 'Создать'}</button>
                        <button type="button" class="unified-btn secondary" id="cancelBtn">Отмена</button>
                    </div>
                </form>
            </div>
        `;
        
        document.body.appendChild(dialog);
        
        // Обработчики событий
        dialog.querySelector('#taskForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveTask(parentId);
            document.body.removeChild(dialog);
        });
        
        dialog.querySelector('#cancelBtn').addEventListener('click', () => {
            this.currentEditId = null;
            document.body.removeChild(dialog);
        });
        
        dialog.addEventListener('click', (e) => {
            if (e.target === dialog) {
                this.currentEditId = null;
                document.body.removeChild(dialog);
            }
        });
        
        // Обработчик изменения приоритета
        const priorityInput = dialog.querySelector('#taskPriority');
        const priorityText = dialog.querySelector('#priorityText');
        
        priorityInput.addEventListener('input', (e) => {
            const value = parseInt(e.target.value) || 0;
            priorityText.textContent = this.getPriorityText(value);
            priorityText.className = `priority-text ${this.getPriorityClass(value)}`;
        });
        
        // Фокус на первое поле
        setTimeout(() => dialog.querySelector('#taskTitle').focus(), 100);
    },
    
    saveTask(parentId = null) {
        const title = document.getElementById('taskTitle').value.trim();
        const description = document.getElementById('taskDescription').value.trim();
        const priority = parseInt(document.getElementById('taskPriority').value) || 50;
        
        if (!title) {
            alert('Введите название задачи');
            return;
        }
        
        if (priority < 0 || priority > 100) {
            alert('Приоритет должен быть от 0 до 100');
            return;
        }
        
        if (this.currentEditId) {
            // Редактирование существующей задачи
            const task = this.findTaskById(this.currentEditId);
            if (task) {
                task.title = title;
                task.description = description;
                task.priority = priority;
                task.updatedAt = new Date().toISOString();
            }
            this.currentEditId = null;
        } else {
            // Создание новой задачи
            const newTask = {
                id: this.generateId(),
                title,
                description,
                priority,
                completed: false,
                expanded: false,
                createdAt: new Date().toISOString(),
                subtasks: []
            };
            
            if (parentId) {
                // Добавляем как подзадачу
                const parentTask = this.findTaskById(parentId);
                if (parentTask) {
                    newTask.parentId = parentId;
                    parentTask.subtasks.push(newTask);
                    parentTask.expanded = true; // Автоматически разворачиваем родительскую задачу
                }
            } else {
                // Добавляем как главную задачу
                this.tasks.push(newTask);
            }
        }
        
        this.saveTasks();
        this.renderTasks();
        
        // Уведомляем о изменении
        if (window.FirebaseStatusWidget) {
            window.FirebaseStatusWidget.onTaskUpdated();
        }
    },
    
    editTask(taskId) {
        this.currentEditId = taskId;
        this.showTaskDialog();
    },
    
    async deleteTask(taskId) {
        if (!confirm('Удалить задачу и все её подзадачи?')) return;
        
        this.removeTaskById(taskId);
        await this.saveTasks();
            this.renderTasks();
        
        // Уведомляем о изменении
        if (window.FirebaseStatusWidget) {
            window.FirebaseStatusWidget.onTaskDeleted();
        }
    },
    
    toggleTaskComplete(taskId) {
        const task = this.findTaskById(taskId);
        if (task) {
            task.completed = !task.completed;
            task.updatedAt = new Date().toISOString();
            
            // Если отмечаем как выполненное, можно также отметить все подзадачи
            if (task.completed && task.subtasks) {
                this.markSubtasksComplete(task.subtasks, true);
            }
            
            this.saveTasks();
            this.renderTasks();
            
            // Уведомляем о изменении
            if (window.FirebaseStatusWidget) {
                window.FirebaseStatusWidget.onTaskUpdated();
            }
        }
    },
    
    markSubtasksComplete(subtasks, completed) {
        subtasks.forEach(subtask => {
            subtask.completed = completed;
            subtask.updatedAt = new Date().toISOString();
            if (subtask.subtasks) {
                this.markSubtasksComplete(subtask.subtasks, completed);
            }
        });
    },
    
    toggleTaskExpand(taskId) {
        const task = this.findTaskById(taskId);
        if (task && task.subtasks && task.subtasks.length > 0) {
            task.expanded = !task.expanded;
            this.renderTasks();
        }
    },
    
    findTaskById(id, tasks = this.tasks) {
        for (const task of tasks) {
            if (task.id === id) {
                return task;
            }
            if (task.subtasks) {
                const found = this.findTaskById(id, task.subtasks);
                if (found) return found;
            }
        }
        return null;
    },
    
    removeTaskById(id, tasks = this.tasks) {
        for (let i = 0; i < tasks.length; i++) {
            if (tasks[i].id === id) {
                tasks.splice(i, 1);
                return true;
            }
            if (tasks[i].subtasks) {
                if (this.removeTaskById(id, tasks[i].subtasks)) {
                    return true;
                }
            }
        }
        return false;
    },
    
    generateId() {
        return 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }
};

// Инициализация при загрузке
document.addEventListener('DOMContentLoaded', async () => {
    try {
        console.log('🚀 Инициализация системы иерархических задач...');
        
        // Ждем инициализации Firebase
        let attempts = 0;
        while (!window.firebaseReady && attempts < 50) {
            await new Promise(resolve => setTimeout(resolve, 100));
            attempts++;
        }
        
        if (window.firebaseReady) {
            console.log('✅ Firebase готов, инициализируем задачи');
        } else {
            console.log('⚠️ Firebase не готов, используем локальный режим');
        }
        
        TaskHierarchy.init();
        
    } catch (error) {
        console.error('❌ Ошибка инициализации задач:', error);
        TaskHierarchy.init(); // Инициализируем даже при ошибке
    }
});