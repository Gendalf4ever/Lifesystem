// Firebase WebSocket прокси инициализация
(function() {
    'use strict';
    
    // Проверяем, что Firebase еще не инициализирован
    if (window.firebaseReady) {
        console.log('✅ Firebase уже готов');
        return;
    }
    
    // Инициализация Firebase + WebSocket прокси
    function init() {
        try {
            // Проверяем готовность Firebase SDK
            if (typeof firebase === 'undefined') {
                console.error('❌ Firebase SDK не загружен');
                return;
            }
            
            if (!window.CONFIG || !window.CONFIG.FIREBASE) {
                console.error('❌ CONFIG не готов');
                return;
            }
            
            // Инициализируем Firebase только если еще не инициализирован
            if (firebase.apps.length === 0) {
                console.log('🚀 Инициализируем Firebase + WebSocket прокси...');
                firebase.initializeApp(window.CONFIG.FIREBASE);
            }
            
            // Получаем сервисы
            window.auth = firebase.auth();
            window.db = firebase.firestore();
            
            // Настраиваем persistence для JWT токенов
            window.auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
                .then(() => console.log('✅ Firebase Auth persistence настроен'))
                .catch(err => console.warn('⚠️ Persistence warning:', err));
            
            // Создаем WebSocket прокси для Firestore
            window.firestoreWS = {
                collection: function(name) {
                    return {
                        get: async function() {
                            try {
                                if (window.FirebaseWS && window.FirebaseWS.getConnectionStatus()) {
                                    console.log(`📄 WebSocket: получаем коллекцию ${name}`);
                                    const data = await window.FirebaseWS.firestoreGet(name);
                                    return {
                                        docs: data.map(item => ({
                                            id: item.id,
                                            data: () => item.data,
                                            exists: true
                                        }))
                                    };
                                } else {
                                    console.log(`📱 Fallback: используем прямое подключение к Firestore для ${name}`);
                                    const snapshot = await window.db.collection(name).get();
                                    return snapshot;
                                }
                            } catch (error) {
                                console.error(`❌ Ошибка получения коллекции ${name}:`, error);
                                return { docs: [] };
                            }
                        },
                        
                        doc: function(docId) {
                            return {
                                get: async function() {
                                    try {
                                        if (window.FirebaseWS && window.FirebaseWS.getConnectionStatus()) {
                                            console.log(`📄 WebSocket: получаем документ ${name}/${docId}`);
                                            const data = await window.FirebaseWS.firestoreGet(name, docId);
                                            return {
                                                id: docId,
                                                exists: data.exists,
                                                data: () => data.data
                                            };
                                        } else {
                                            console.log(`📱 Fallback: прямое подключение к Firestore для ${name}/${docId}`);
                                            return await window.db.collection(name).doc(docId).get();
                                        }
                                    } catch (error) {
                                        console.error(`❌ Ошибка получения документа ${name}/${docId}:`, error);
                                        return { exists: false };
                                    }
                                },
                                
                                set: async function(data) {
                                    try {
                                        if (window.FirebaseWS && window.FirebaseWS.getConnectionStatus()) {
                                            console.log(`💾 WebSocket: сохраняем ${name}/${docId}`);
                                            return await window.FirebaseWS.firestoreSet(name, data, docId);
                                        } else {
                                            console.log(`💾 Fallback: прямое сохранение в Firestore для ${name}/${docId}`);
                                            return await window.db.collection(name).doc(docId).set(data);
                                        }
                                    } catch (error) {
                                        console.error(`❌ Ошибка сохранения ${name}/${docId}:`, error);
                                        throw error;
                                    }
                                },
                                
                                delete: async function() {
                                    try {
                                        if (window.FirebaseWS && window.FirebaseWS.getConnectionStatus()) {
                                            console.log(`🗑️ WebSocket: удаляем ${name}/${docId}`);
                                            return await window.FirebaseWS.firestoreDelete(name, docId);
                                        } else {
                                            console.log(`🗑️ Fallback: прямое удаление из Firestore для ${name}/${docId}`);
                                            return await window.db.collection(name).doc(docId).delete();
                                        }
                                    } catch (error) {
                                        console.error(`❌ Ошибка удаления ${name}/${docId}:`, error);
                                        throw error;
                                    }
                                }
                            };
                        },
                        
                        add: async function(data) {
                            try {
                                if (window.FirebaseWS && window.FirebaseWS.getConnectionStatus()) {
                                    console.log(`➕ WebSocket: добавляем в ${name}`);
                                    return await window.FirebaseWS.firestoreSet(name, data);
                                } else {
                                    console.log(`➕ Fallback: прямое добавление в Firestore для ${name}`);
                                    return await window.db.collection(name).add(data);
                                }
                            } catch (error) {
                                console.error(`❌ Ошибка добавления в ${name}:`, error);
                                throw error;
                            }
                        },
                        
                        onSnapshot: function(callback) {
                            try {
                                if (window.FirebaseWS && window.FirebaseWS.getConnectionStatus()) {
                                    console.log(`👁️ WebSocket: подписка на ${name}`);
                                    return window.FirebaseWS.firestoreListen(name, callback);
                                } else {
                                    console.log(`👁️ Fallback: прямая подписка на Firestore для ${name}`);
                                    return window.db.collection(name).onSnapshot(callback);
                                }
                            } catch (error) {
                                console.error(`❌ Ошибка подписки на ${name}:`, error);
                                return () => {}; // Пустая функция отписки
                            }
                        }
                    };
                }
            };
            
            // Настраиваем мониторинг аутентификации
            window.auth.onAuthStateChanged(async (user) => {
                console.log('🔐 Auth state:', user ? `Залогинен: ${user.email}` : 'Не авторизован');
                
                // Пытаемся синхронизировать с WebSocket (но не блокируем работу при ошибках)
                if (user && window.FirebaseWS) {
                    try {
                        // Проверяем, что WebSocket подключен
                        if (window.FirebaseWS.getConnectionStatus()) {
                            const idToken = await user.getIdToken();
                            await window.FirebaseWS.signInWithIdToken(idToken);
                            console.log('🔥 Синхронизация с WebSocket успешна');
                        } else {
                            console.log('⚠️ WebSocket не подключен, пропускаем синхронизацию');
                        }
                    } catch (error) {
                        console.warn('⚠️ Ошибка синхронизации с WebSocket:', error);
                        // Продолжаем работу без WebSocket
                    }
                }
                
                // Сохраняем/очищаем сессию (только если не управляется authModule)
                if (!window.authModule || !window.authModule.currentUser) {
                    if (user && window.SessionManager) {
                        window.SessionManager.saveSession(user);
                    } else if (!user && window.SessionManager) {
                        window.SessionManager.clearSession();
                    }
                }
                
                // Уведомляем authModule о изменении (только если он не управляет этим сам)
                if (window.authModule && !window.authModule.currentUser) {
                    window.authModule.currentUser = user;
                    if (user) {
                        window.authModule.executeCallback('onLoginCallback', user);
                    } else {
                        window.authModule.executeCallback('onLogoutCallback');
                    }
                }
            });
            
            // Отмечаем что Firebase готов
            window.firebaseReady = true;
            console.log('✅ Firebase + WebSocket прокси готов к работе');
            
        } catch (error) {
            console.error('❌ Ошибка инициализации Firebase:', error);
            window.firebaseReady = false;
        }
    }
    
    // Ждем загрузки FirebaseWS клиента
    function waitForFirebaseWS() {
        if (window.FirebaseWS) {
            init();
        } else {
            setTimeout(waitForFirebaseWS, 100);
        }
    }
    
    // Немедленный запуск или ожидание
    if (window.FirebaseWS) {
        init();
    } else {
        waitForFirebaseWS();
    }
    
})();