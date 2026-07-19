/* ===== IndexedDB 封装 ===== */
const DB_NAME = 'study-assistant';
const DB_VERSION = 1;

const StudyDB = {
    db: null,

    async open() {
        if (this.db) return this.db;
        return new Promise((resolve, reject) => {
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('courses')) {
                    const s = db.createObjectStore('courses', { keyPath: 'id', autoIncrement: true });
                    s.createIndex('createdAt', 'createdAt');
                }
                if (!db.objectStoreNames.contains('documents')) {
                    const s = db.createObjectStore('documents', { keyPath: 'id', autoIncrement: true });
                    s.createIndex('courseId', 'courseId');
                    s.createIndex('createdAt', 'createdAt');
                }
                if (!db.objectStoreNames.contains('aiResults')) {
                    const s = db.createObjectStore('aiResults', { keyPath: 'id', autoIncrement: true });
                    s.createIndex('documentId', 'documentId');
                    s.createIndex('courseId', 'courseId');
                    s.createIndex('type', 'type');
                    s.createIndex('createdAt', 'createdAt');
                }
            };
            req.onsuccess = (e) => { this.db = e.target.result; resolve(this.db); };
            req.onerror = (e) => { reject(e.target.error); };
        });
    },

    _tx(store, mode = 'readonly') {
        return this.db.transaction(store, mode).objectStore(store);
    },

    // ---- Courses ----
    async addCourse(data) {
        const db = await this.open();
        data.createdAt = Date.now();
        data.updatedAt = Date.now();
        return new Promise((resolve, reject) => {
            const req = this._tx('courses', 'readwrite').add(data);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async getCourse(id) {
        await this.open();
        return new Promise((resolve, reject) => {
            const req = this._tx('courses').get(id);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async getAllCourses() {
        await this.open();
        return new Promise((resolve, reject) => {
            const req = this._tx('courses').getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async updateCourse(data) {
        await this.open();
        data.updatedAt = Date.now();
        return new Promise((resolve, reject) => {
            const req = this._tx('courses', 'readwrite').put(data);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async deleteCourse(id) {
        await this.open();
        const db = this.db;
        const tx = db.transaction(['courses', 'documents', 'aiResults'], 'readwrite');
        tx.objectStore('courses').delete(id);
        const docIdx = tx.objectStore('documents').index('courseId');
        const docsReq = docIdx.getAll(id);
        docsReq.onsuccess = () => {
            docsReq.result.forEach(doc => {
                tx.objectStore('documents').delete(doc.id);
                const aiIdx = tx.objectStore('aiResults').index('documentId');
                aiIdx.openCursor(doc.id).onsuccess = (e) => {
                    const cursor = e.target.result;
                    if (cursor) { cursor.delete(); cursor.continue(); }
                };
            });
        };
        return new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    },

    // ---- Documents ----
    async addDocument(data) {
        const db = await this.open();
        data.createdAt = Date.now();
        return new Promise((resolve, reject) => {
            const req = this._tx('documents', 'readwrite').add(data);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async getDocument(id) {
        await this.open();
        return new Promise((resolve, reject) => {
            const req = this._tx('documents').get(id);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async getDocumentsByCourse(courseId) {
        await this.open();
        return new Promise((resolve, reject) => {
            const req = this._tx('documents').index('courseId').getAll(courseId);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async getAllDocuments() {
        await this.open();
        return new Promise((resolve, reject) => {
            const req = this._tx('documents').getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async deleteDocument(id) {
        await this.open();
        const tx = this.db.transaction(['documents', 'aiResults'], 'readwrite');
        tx.objectStore('documents').delete(id);
        const aiIdx = tx.objectStore('aiResults').index('documentId');
        aiIdx.openCursor(id).onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) { cursor.delete(); cursor.continue(); }
        };
        return new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    },

    // ---- AI Results ----
    async addResult(data) {
        await this.open();
        data.createdAt = Date.now();
        return new Promise((resolve, reject) => {
            const req = this._tx('aiResults', 'readwrite').add(data);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async getResultsByDocument(docId) {
        await this.open();
        return new Promise((resolve, reject) => {
            const req = this._tx('aiResults').index('documentId').getAll(docId);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async getAllResults() {
        await this.open();
        return new Promise((resolve, reject) => {
            const req = this._tx('aiResults').getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    },

    async deleteResult(id) {
        await this.open();
        return new Promise((resolve, reject) => {
            const req = this._tx('aiResults', 'readwrite').delete(id);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
        });
    },

    async clearAllResults() {
        await this.open();
        return new Promise((resolve, reject) => {
            const req = this._tx('aiResults', 'readwrite').clear();
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
        });
    },

    // ---- Update Course Doc Count ----
    async updateCourseDocCount(courseId) {
        const docs = await this.getDocumentsByCourse(courseId);
        const course = await this.getCourse(courseId);
        if (course) {
            course.docCount = docs.length;
            await this.updateCourse(course);
        }
    }
};
