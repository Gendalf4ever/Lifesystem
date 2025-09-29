// Firebase WebSocket Proxy Server для LifeSystem
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const url = require('url');

// Firebase Admin SDK
const admin = require('firebase-admin');

class FirebaseWebSocketServer {
    constructor(port = 8080) {
        this.port = port;
        this.clients = new Set();
        this.authenticatedClients = new Map(); // Map<WebSocket, UserData>
        this.userSessions = new Map(); // Map<userId, {ws, userData}>
        this.server = null;
        this.wss = null;
        
        this.initFirebase();
        this.init();
    }
    
    initFirebase() {
        try {
            // Попытка инициализации Firebase Admin SDK
            if (!admin.apps.length) {
                // Пробуем инициализировать с минимальными настройками
                admin.initializeApp({
                    projectId: 'lifesystem-1f319'
                });
            }
            
            this.auth = admin.auth();
            this.firestore = admin.firestore();
            this.firebaseAvailable = true;
            
            console.log('✅ Firebase Admin SDK инициализирован');
        } catch (error) {
            console.error('❌ Ошибка инициализации Firebase Admin:', error);
            console.log('🔄 Работаем в demo режиме (имитация Firebase)');
            this.firebaseAvailable = false;
            
            // Создаем заглушки для демо режима
            this.setupMockFirebase();
        }
    }
    
    setupMockFirebase() {
        // Имитация Firebase для демонстрации
        this.mockUsers = new Map();
        this.mockDatabase = new Map();
        
        console.log('🎭 Mock Firebase инициализирован');
        
        // Создаем тестового пользователя
        this.mockUsers.set('test@example.com', {
            uid: 'test-user-123',
            email: 'test@example.com',
            emailVerified: true,
            password: 'test123' // В реальности пароли хешируются
        });
    }
    
    async findFreePort(startPort) {
        const net = require('net');
        return new Promise((resolve) => {
            const server = net.createServer();
            server.listen(startPort, (err) => {
                if (err) {
                    server.close();
                    resolve(this.findFreePort(startPort + 1));
                } else {
                    const port = server.address().port;
                    server.close();
                    resolve(port);
                }
            });
        });
    }
    
    async init() {
        try {
            // Находим свободный порт
            this.port = await this.findFreePort(this.port);
            
            // Создаем HTTP сервер
            this.server = http.createServer((req, res) => {
                this.handleHttpRequest(req, res);
            });
            
            // Создаем WebSocket сервер
            this.wss = new WebSocket.Server({ 
                server: this.server,
                path: '/ws'
            });
            
            this.setupWebSocketHandlers();
            this.startServer();
        } catch (error) {
            console.error('❌ Ошибка инициализации сервера:', error);
            process.exit(1);
        }
    }
    
    setupWebSocketHandlers() {
        this.wss.on('connection', (ws, req) => {
            console.log(`✅ Новое WebSocket подключение с ${req.socket.remoteAddress}`);
            
            this.clients.add(ws);
            
            // Отправляем приветственное сообщение
            this.sendToClient(ws, {
                type: 'connection_established',
                message: 'WebSocket подключение к Firebase прокси установлено',
                timestamp: new Date().toISOString(),
                firebaseAvailable: this.firebaseAvailable !== false
            });
            
            // Обработчик сообщений от клиента
            ws.on('message', async (data) => {
                try {
                    const message = JSON.parse(data);
                    await this.handleClientMessage(ws, message);
                } catch (error) {
                    console.error('Ошибка парсинга сообщения:', error);
                    this.sendError(ws, 'invalid_message', 'Неверный формат сообщения');
                }
            });
            
            // Обработчик отключения
            ws.on('close', () => {
                console.log('🔴 WebSocket подключение закрыто');
                this.clients.delete(ws);
                
                // Удаляем из аутентифицированных клиентов
                const userData = this.authenticatedClients.get(ws);
                if (userData) {
                    this.authenticatedClients.delete(ws);
                    this.userSessions.delete(userData.uid);
                    console.log(`👤 Пользователь ${userData.email} отключился`);
                }
            });
            
            // Обработчик ошибок
            ws.on('error', (error) => {
                console.error('❌ Ошибка WebSocket:', error);
                this.clients.delete(ws);
                this.authenticatedClients.delete(ws);
            });
        });
    }
    
    async handleClientMessage(ws, message) {
        console.log('📨 Получено сообщение:', message.type);
        
        try {
            switch (message.type) {
                case 'auth_login':
                    await this.handleLogin(ws, message);
                    break;
                case 'auth_register':
                    await this.handleRegister(ws, message);
                    break;
                case 'auth_logout':
                    await this.handleLogout(ws, message);
                    break;
                case 'auth_verify_token':
                    await this.handleVerifyToken(ws, message);
                    break;
                case 'firestore_get':
                    await this.handleFirestoreGet(ws, message);
                    break;
                case 'firestore_set':
                    await this.handleFirestoreSet(ws, message);
                    break;
                case 'firestore_delete':
                    await this.handleFirestoreDelete(ws, message);
                    break;
                case 'firestore_listen':
                    await this.handleFirestoreListen(ws, message);
                    break;
                case 'page_visited':
                    this.handlePageVisit(ws, message);
                    break;
                default:
                    this.sendError(ws, 'unknown_type', `Неизвестный тип сообщения: ${message.type}`);
            }
        } catch (error) {
            console.error(`❌ Ошибка обработки ${message.type}:`, error);
            this.sendError(ws, 'server_error', 'Внутренняя ошибка сервера');
        }
    }
    
    // Firebase Auth методы
    async handleLogin(ws, message) {
        const { email, password, idToken } = message.data;
        
        try {
            if (this.firebaseAvailable && idToken) {
                // Верификация ID токена через Firebase Admin
                const decodedToken = await this.auth.verifyIdToken(idToken);
                const userRecord = await this.auth.getUser(decodedToken.uid);
                
                const userData = {
                    uid: userRecord.uid,
                    email: userRecord.email,
                    displayName: userRecord.displayName,
                    emailVerified: userRecord.emailVerified
                };
                
                this.authenticatedClients.set(ws, userData);
                this.userSessions.set(userData.uid, { ws, userData });
                
                this.sendToClient(ws, {
                    type: 'auth_success',
                    action: 'login',
                    user: userData,
                    message: 'Успешный вход в систему',
                    requestId: message.data.requestId
                });
                
                console.log(`✅ Пользователь вошел через Firebase: ${userData.email}`);
                
            } else if (!this.firebaseAvailable && idToken) {
                // Mock режим - простая проверка токена
                console.log('🎭 Mock аутентификация с токеном');
                
                // В реальном приложении здесь была бы проверка JWT
                const userData = {
                    uid: 'mock-user-' + Date.now(),
                    email: email || 'mock@example.com',
                    displayName: 'Mock User',
                    emailVerified: true
                };
                
                this.authenticatedClients.set(ws, userData);
                this.userSessions.set(userData.uid, { ws, userData });
                
                this.sendToClient(ws, {
                    type: 'auth_success',
                    action: 'login',
                    user: userData,
                    message: 'Успешный вход в систему (demo режим)',
                    requestId: message.data.requestId
                });
                
                console.log(`✅ Mock пользователь вошел: ${userData.email}`);
                
            } else {
                this.sendError(ws, 'auth_error', 'ID токен не предоставлен', message.data.requestId);
            }
        } catch (error) {
            console.error('Ошибка входа:', error);
            this.sendError(ws, 'auth_error', 'Ошибка аутентификации: ' + error.message, message.data.requestId);
        }
    }
    
    async handleRegister(ws, message) {
        // Регистрация также должна происходить на клиенте
        this.sendError(ws, 'auth_error', 'Регистрация должна происходить на клиенте с Firebase SDK');
    }
    
    async handleLogout(ws, message) {
        const userData = this.authenticatedClients.get(ws);
        if (userData) {
            this.authenticatedClients.delete(ws);
            this.userSessions.delete(userData.uid);
            
            this.sendToClient(ws, {
                type: 'auth_success',
                action: 'logout',
                message: 'Успешный выход из системы'
            });
            
            console.log(`👋 Пользователь вышел: ${userData.email}`);
        }
    }
    
    async handleVerifyToken(ws, message) {
        const { idToken } = message.data;
        
        try {
            const decodedToken = await this.auth.verifyIdToken(idToken);
            const userRecord = await this.auth.getUser(decodedToken.uid);
            
            const userData = {
                uid: userRecord.uid,
                email: userRecord.email,
                displayName: userRecord.displayName,
                emailVerified: userRecord.emailVerified
            };
            
            this.sendToClient(ws, {
                type: 'auth_verified',
                user: userData,
                valid: true
            });
        } catch (error) {
            this.sendToClient(ws, {
                type: 'auth_verified',
                valid: false,
                error: 'Недействительный токен'
            });
        }
    }
    
    // Firestore методы
    async handleFirestoreGet(ws, message) {
        if (!this.authenticatedClients.has(ws)) {
            return this.sendError(ws, 'auth_required', 'Требуется аутентификация', message.data.requestId);
        }
        
        const { collection, document, requestId } = message.data;
        const userData = this.authenticatedClients.get(ws);
        
        try {
            let result;
            
            if (this.firebaseAvailable) {
                // Реальный Firestore
                if (document) {
                    const docRef = this.firestore.collection(collection).doc(document);
                    const doc = await docRef.get();
                    
                    result = {
                        exists: doc.exists,
                        data: doc.exists ? doc.data() : null,
                        id: doc.id
                    };
                } else {
                    const collectionRef = this.firestore.collection(collection)
                        .where('userId', '==', userData.uid);
                    const snapshot = await collectionRef.get();
                    
                    result = snapshot.docs.map(doc => ({
                        id: doc.id,
                        data: doc.data()
                    }));
                }
            } else {
                // Mock Firestore
                const collectionKey = `${collection}_${userData.uid}`;
                
                if (document) {
                    const docKey = `${collectionKey}_${document}`;
                    const data = this.mockDatabase.get(docKey);
                    
                    result = {
                        exists: !!data,
                        data: data || null,
                        id: document
                    };
                } else {
                    // Получаем все документы пользователя в коллекции
                    const userDocs = [];
                    for (const [key, value] of this.mockDatabase.entries()) {
                        if (key.startsWith(collectionKey + '_')) {
                            const docId = key.replace(collectionKey + '_', '');
                            userDocs.push({
                                id: docId,
                                data: value
                            });
                        }
                    }
                    result = userDocs;
                }
                
                console.log(`🎭 Mock Firestore GET: ${collection}/${document || 'collection'}`);
            }
            
            this.sendToClient(ws, {
                type: 'firestore_result',
                action: 'get',
                requestId,
                data: result
            });
            
        } catch (error) {
            console.error('Firestore get error:', error);
            this.sendError(ws, 'firestore_error', error.message, requestId);
        }
    }
    
    async handleFirestoreSet(ws, message) {
        if (!this.authenticatedClients.has(ws)) {
            return this.sendError(ws, 'auth_required', 'Требуется аутентификация');
        }
        
        const { collection, document, data, requestId } = message.data;
        const userData = this.authenticatedClients.get(ws);
        
        try {
            // Добавляем userId к данным для безопасности
            const dataWithUser = {
                ...data,
                userId: userData.uid,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            };
            
            let result;
            
            if (document) {
                // Обновление существующего документа
                const docRef = this.firestore.collection(collection).doc(document);
                await docRef.set(dataWithUser, { merge: true });
                result = { id: document };
            } else {
                // Создание нового документа
                dataWithUser.createdAt = admin.firestore.FieldValue.serverTimestamp();
                const docRef = await this.firestore.collection(collection).add(dataWithUser);
                result = { id: docRef.id };
            }
            
            this.sendToClient(ws, {
                type: 'firestore_result',
                action: 'set',
                requestId,
                data: result
            });
            
            // Уведомляем других клиентов этого пользователя об изменении
            this.broadcastToUser(userData.uid, {
                type: 'firestore_update',
                collection,
                document: result.id,
                data: dataWithUser
            }, ws);
            
        } catch (error) {
            console.error('Firestore set error:', error);
            this.sendError(ws, 'firestore_error', error.message, requestId);
        }
    }
    
    async handleFirestoreDelete(ws, message) {
        if (!this.authenticatedClients.has(ws)) {
            return this.sendError(ws, 'auth_required', 'Требуется аутентификация');
        }
        
        const { collection, document, requestId } = message.data;
        const userData = this.authenticatedClients.get(ws);
        
        try {
            // Проверяем, что документ принадлежит пользователю
            const docRef = this.firestore.collection(collection).doc(document);
            const doc = await docRef.get();
            
            if (!doc.exists || doc.data().userId !== userData.uid) {
                return this.sendError(ws, 'permission_denied', 'Нет доступа к документу', requestId);
            }
            
            await docRef.delete();
            
            this.sendToClient(ws, {
                type: 'firestore_result',
                action: 'delete',
                requestId,
                data: { success: true }
            });
            
            // Уведомляем других клиентов об удалении
            this.broadcastToUser(userData.uid, {
                type: 'firestore_delete',
                collection,
                document
            }, ws);
            
        } catch (error) {
            console.error('Firestore delete error:', error);
            this.sendError(ws, 'firestore_error', error.message, requestId);
        }
    }
    
    async handleFirestoreListen(ws, message) {
        if (!this.authenticatedClients.has(ws)) {
            return this.sendError(ws, 'auth_required', 'Требуется аутентификация');
        }
        
        const { collection, requestId } = message.data;
        const userData = this.authenticatedClients.get(ws);
        
        try {
            // Создаем слушатель для коллекции пользователя
            const collectionRef = this.firestore.collection(collection)
                .where('userId', '==', userData.uid);
            
            const unsubscribe = collectionRef.onSnapshot((snapshot) => {
                const changes = snapshot.docChanges().map(change => ({
                    type: change.type,
                    doc: {
                        id: change.doc.id,
                        data: change.doc.data()
                    }
                }));
                
                this.sendToClient(ws, {
                    type: 'firestore_listen',
                    requestId,
                    changes
                });
            });
            
            // Сохраняем unsubscribe функцию для отмены при отключении
            if (!ws.firestoreListeners) {
                ws.firestoreListeners = new Map();
            }
            ws.firestoreListeners.set(requestId, unsubscribe);
            
        } catch (error) {
            console.error('Firestore listen error:', error);
            this.sendError(ws, 'firestore_error', error.message, requestId);
        }
    }
    
    handlePageVisit(ws, message) {
        console.log(`👤 Пользователь посетил страницу: ${message.page}`);
        
        // Можно отправить аналитику или уведомления другим клиентам
        const userData = this.authenticatedClients.get(ws);
        if (userData) {
            this.broadcastToOthers(ws, {
                type: 'user_activity',
                user: userData.email,
                page: message.page,
                timestamp: new Date().toISOString()
            });
        }
    }
    
    // Вспомогательные методы
    sendToClient(ws, data) {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(data));
        }
    }
    
    sendError(ws, errorType, message, requestId = null) {
        this.sendToClient(ws, {
            type: 'error',
            errorType,
            message,
            requestId,
            timestamp: new Date().toISOString()
        });
    }
    
    broadcastToAll(data) {
        this.clients.forEach(client => {
            this.sendToClient(client, data);
        });
    }
    
    broadcastToOthers(sender, data) {
        this.clients.forEach(client => {
            if (client !== sender) {
                this.sendToClient(client, data);
            }
        });
    }
    
    broadcastToUser(userId, data, excludeWs = null) {
        const session = this.userSessions.get(userId);
        if (session && session.ws !== excludeWs) {
            this.sendToClient(session.ws, data);
        }
    }
    
    // HTTP сервер для статических файлов
    handleHttpRequest(req, res) {
        const parsedUrl = url.parse(req.url, true);
        let pathname = parsedUrl.pathname;
        
        // Корневая страница
        if (pathname === '/') {
            pathname = '/index.html';
        }
        
        // Путь к файлу
        const filePath = path.join(__dirname, 'public', pathname);
        
        // Определяем MIME тип
        const extname = path.extname(filePath);
        const mimeTypes = {
            '.html': 'text/html',
            '.js': 'application/javascript',
            '.css': 'text/css',
            '.json': 'application/json',
            '.png': 'image/png',
            '.jpg': 'image/jpg',
            '.gif': 'image/gif',
            '.ico': 'image/x-icon'
        };
        
        const contentType = mimeTypes[extname] || 'application/octet-stream';
        
        // Читаем файл
        fs.readFile(filePath, (err, content) => {
            if (err) {
                if (err.code === 'ENOENT') {
                    res.writeHead(404, { 'Content-Type': 'text/html' });
                    res.end(`<h1>404 - Страница не найдена</h1><p>Запрашиваемая страница ${pathname} не существует.</p><a href="/">Вернуться на главную</a>`);
                } else {
                    res.writeHead(500, { 'Content-Type': 'text/html' });
                    res.end(`<h1>500 - Внутренняя ошибка сервера</h1><p>Произошла ошибка при обработке запроса.</p>`);
                }
            } else {
                res.writeHead(200, { 
                    'Content-Type': contentType,
                    'Cache-Control': 'no-cache'
                });
                res.end(content);
            }
        });
    }
    
    startServer() {
        this.server.on('error', (err) => {
            if (err.code === 'EADDRINUSE') {
                console.log(`❌ Порт ${this.port} занят, ищем свободный...`);
                this.findFreePort(this.port + 1).then(newPort => {
                    this.port = newPort;
                    this.startServer();
                });
            } else {
                console.error('❌ Ошибка сервера:', err);
                process.exit(1);
            }
        });
        
        this.server.listen(this.port, '0.0.0.0', () => {
            const interfaces = require('os').networkInterfaces();
            let localIP = 'localhost';
            
            for (const name of Object.keys(interfaces)) {
                for (const net of interfaces[name]) {
                    if (net.family === 'IPv4' && !net.internal) {
                        localIP = net.address;
                        break;
                    }
                }
            }
            
            console.log(`\n🚀 Firebase WebSocket сервер запущен на порту ${this.port}`);
            console.log(`📱 Локально: http://localhost:${this.port}`);
            console.log(`🌐 В сети: http://${localIP}:${this.port}`);
            console.log(`🔌 WebSocket: ws://${localIP}:${this.port}/ws`);
            console.log(`🔥 Firebase интеграция активна`);
            console.log(`💡 Сервер доступен с любого IP в сети\n`);
        });
    }
    
    getStats() {
        return {
            connectedClients: this.clients.size,
            authenticatedUsers: this.authenticatedClients.size,
            uptime: process.uptime(),
            port: this.port
        };
    }
}

// Запускаем Firebase WebSocket сервер
(async () => {
    try {
        console.log('🔄 Инициализация Firebase WebSocket сервера...');
        const server = new FirebaseWebSocketServer(process.env.PORT || 8080);
    } catch (error) {
        console.error('❌ Критическая ошибка запуска:', error);
        process.exit(1);
    }
})();

// Обработка сигналов завершения
process.on('SIGTERM', () => {
    console.log('🛑 Получен сигнал SIGTERM, завершаем сервер...');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('🛑 Получен сигнал SIGINT, завершаем сервер...');
    process.exit(0);
});

module.exports = FirebaseWebSocketServer;