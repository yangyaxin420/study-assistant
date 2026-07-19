/* ===== 应用主逻辑 ===== */
const App = {
    state: {
        view: 'home',
        courseId: null,
        docId: null,
        courses: [],
        documents: [],
        aiResults: [],
        selectedFile: null,
        confirmCallback: null
    },

    /* ========== 初始化 ========== */
    async init() {
        StudyAI.init();

        // 设置 pdf.js worker
        if (window.pdfjsLib) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }

        // 恢复 API Key 显示状态
        if (StudyAI.getKey()) {
            document.getElementById('api-key-input').value = StudyAI.getKey();
        }
        document.getElementById('api-model-select').value = StudyAI.getModel();

        // 绑定事件
        this.bindEvents();

        // 加载数据
        await this.loadCourses();
    },

    /* ========== 事件绑定 ========== */
    bindEvents() {
        // 导航
        document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
            btn.addEventListener('click', () => this.switchView(btn.dataset.view));
        });

        // Logo 点击回首页
        document.getElementById('logo-home').addEventListener('click', () => this.switchView('home'));

        // 返回按钮
        document.querySelectorAll('.back-btn').forEach(btn => {
            btn.addEventListener('click', () => this.switchView(btn.dataset.view));
        });

        // 新建课程
        document.getElementById('create-course-btn').addEventListener('click', () => this.openModal('modal-course'));
        document.getElementById('save-course-btn').addEventListener('click', () => this.handleSaveCourse());

        // 上传资料
        document.getElementById('upload-doc-btn').addEventListener('click', () => this.openUploadModal());
        document.getElementById('save-doc-btn').addEventListener('click', () => this.handleSaveDocument());

        // 上传区域
        const uploadZone = document.getElementById('upload-zone');
        const fileInput = document.getElementById('file-input');
        uploadZone.addEventListener('click', () => fileInput.click());
        uploadZone.addEventListener('dragover', (e) => { e.preventDefault(); uploadZone.classList.add('dragover'); });
        uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
        uploadZone.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadZone.classList.remove('dragover');
            const file = e.dataTransfer.files[0];
            if (file) this.handleFileSelect(file);
        });
        fileInput.addEventListener('change', (e) => {
            if (e.target.files[0]) this.handleFileSelect(e.target.files[0]);
        });

        // AI 生成
        document.getElementById('gen-outline-btn').addEventListener('click', () => this.handleGenerate('outline'));
        document.getElementById('gen-exam-btn').addEventListener('click', () => this.handleGenerate('exam'));
        document.getElementById('gen-practice-btn').addEventListener('click', () => this.handleGenerate('practice'));

        // 错题分析
        document.getElementById('analyze-mistakes-btn').addEventListener('click', () => this.handleAnalyzeMistakes());

        // 设置
        document.getElementById('settings-btn').addEventListener('click', () => this.openModal('modal-settings'));
        document.getElementById('save-api-btn').addEventListener('click', () => this.handleSaveSettings());
        document.getElementById('toggle-key-btn').addEventListener('click', () => {
            const input = document.getElementById('api-key-input');
            const btn = document.getElementById('toggle-key-btn');
            if (input.type === 'password') {
                input.type = 'text';
                btn.textContent = '隐藏';
            } else {
                input.type = 'password';
                btn.textContent = '显示';
            }
        });

        // 历史清空
        document.getElementById('clear-history-btn').addEventListener('click', () => {
            this.showConfirm('确认清空所有历史记录？此操作不可撤销。', async () => {
                await StudyDB.clearAllResults();
                this.showToast('已清空历史记录', 'success');
                this.loadHistory();
            });
        });

        // 模态框关闭
        document.querySelectorAll('.close-modal').forEach(btn => {
            btn.addEventListener('click', () => {
                this.closeModal(btn.dataset.modal);
            });
        });
        document.querySelectorAll('.modal-overlay').forEach(overlay => {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    overlay.classList.remove('active');
                }
            });
        });

        // Enter 键提交课程
        document.getElementById('course-name').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this.handleSaveCourse();
        });

        // 确认按钮
        document.getElementById('confirm-btn').addEventListener('click', () => {
            if (this.state.confirmCallback) {
                this.state.confirmCallback();
                this.state.confirmCallback = null;
            }
            this.closeModal('modal-confirm');
        });
    },

    /* ========== 视图切换 ========== */
    switchView(view, params = {}) {
        this.state.view = view;

        // 更新导航
        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        document.querySelector(`.nav-btn[data-view="${view === 'course' || view === 'document' ? 'home' : view}"]`)?.classList.add('active');

        // 隐藏所有视图
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));

        switch (view) {
            case 'home':
                document.getElementById('view-home').classList.add('active');
                this.loadCourses();
                break;
            case 'course':
                document.getElementById('view-course').classList.add('active');
                this.state.courseId = params.courseId;
                this.loadCourseDetail(params.courseId);
                break;
            case 'document':
                document.getElementById('view-document').classList.add('active');
                this.state.docId = params.docId;
                this.state.courseId = params.courseId;
                this.loadDocumentView(params.docId);
                break;
            case 'history':
                document.getElementById('view-history').classList.add('active');
                this.loadHistory();
                break;
        }
    },

    /* ========== 课程 ========== */
    async loadCourses() {
        const courses = await StudyDB.getAllCourses();

        // 获取每个课程的文档数
        for (const course of courses) {
            const docs = await StudyDB.getDocumentsByCourse(course.id);
            course.docCount = docs.length;
        }

        courses.sort((a, b) => b.createdAt - a.createdAt);
        this.state.courses = courses;

        const grid = document.getElementById('course-grid');
        const empty = document.getElementById('empty-course');

        if (courses.length === 0) {
            grid.innerHTML = '';
            empty.style.display = 'block';
            return;
        }

        empty.style.display = 'none';
        grid.innerHTML = courses.map(c => `
            <div class="course-card" data-id="${c.id}">
                <div class="course-card-top">
                    <h3>${this.escapeHtml(c.name)}</h3>
                    <div class="card-actions">
                        <button class="icon-btn delete-course-btn" title="删除课程">🗑️</button>
                    </div>
                </div>
                ${c.desc ? `<p class="course-desc">${this.escapeHtml(c.desc)}</p>` : ''}
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span class="doc-count">${c.docCount || 0} 份资料</span>
                    <span class="course-time">${this.formatDate(c.createdAt)}</span>
                </div>
            </div>
        `).join('');

        // 点击课程卡片
        grid.querySelectorAll('.course-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (e.target.closest('.delete-course-btn')) return;
                this.switchView('course', { courseId: Number(card.dataset.id) });
            });
        });

        // 删除课程
        grid.querySelectorAll('.delete-course-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const card = btn.closest('.course-card');
                const id = Number(card.dataset.id);
                const course = this.state.courses.find(c => c.id === id);
                this.showConfirm(`确认删除课程「${course?.name || ''}」及其所有资料？`, async () => {
                    await StudyDB.deleteCourse(id);
                    this.showToast('已删除课程', 'success');
                    this.loadCourses();
                });
            });
        });
    },

    async handleSaveCourse() {
        const nameInput = document.getElementById('course-name');
        const descInput = document.getElementById('course-desc');
        const name = nameInput.value.trim();
        if (!name) {
            this.showToast('请输入课程名称', 'error');
            return;
        }

        await StudyDB.addCourse({ name, desc: descInput.value.trim() });
        nameInput.value = '';
        descInput.value = '';
        this.closeModal('modal-course');
        this.showToast(`已创建课程「${name}」`, 'success');
        this.loadCourses();
    },

    /* ========== 课程详情 ========== */
    async loadCourseDetail(courseId) {
        const course = await StudyDB.getCourse(courseId);
        if (!course) {
            this.switchView('home');
            return;
        }

        document.getElementById('course-title').textContent = course.name;

        const docs = await StudyDB.getDocumentsByCourse(courseId);
        docs.sort((a, b) => b.createdAt - a.createdAt);
        this.state.documents = docs;

        const list = document.getElementById('doc-list');
        const empty = document.getElementById('empty-doc');

        if (docs.length === 0) {
            list.innerHTML = '';
            empty.style.display = 'block';
            return;
        }

        empty.style.display = 'none';

        // 获取每个文档的 AI 结果
        for (const doc of docs) {
            const results = await StudyDB.getResultsByDocument(doc.id);
            doc.hasAI = results.length > 0;
        }

        const typeIcons = { pdf: '📕', txt: '📄', md: '📝' };

        list.innerHTML = docs.map(d => `
            <div class="doc-item" data-id="${d.id}">
                <span class="doc-type-icon">${typeIcons[d.type] || '📄'}</span>
                <div class="doc-info">
                    <h4>${this.escapeHtml(d.title)}</h4>
                    <div class="doc-sub">${this.formatDate(d.createdAt)} · ${this.countWords(d.content)} 字</div>
                </div>
                <span class="doc-status ${d.hasAI ? 'has-ai' : 'no-ai'}">${d.hasAI ? '已分析' : '待分析'}</span>
            </div>
        `).join('');

        list.querySelectorAll('.doc-item').forEach(item => {
            item.addEventListener('click', () => {
                this.switchView('document', {
                    docId: Number(item.dataset.id),
                    courseId
                });
            });
        });
    },

    /* ========== 文档视图 ========== */
    async loadDocumentView(docId) {
        const doc = await StudyDB.getDocument(docId);
        if (!doc) {
            this.switchView('course', { courseId: this.state.courseId });
            return;
        }

        const course = await StudyDB.getCourse(doc.courseId);
        const typeLabels = { pdf: 'PDF', txt: '文本', md: 'Markdown' };

        document.getElementById('doc-title').textContent = doc.title;
        document.getElementById('doc-meta').textContent =
            `${course?.name || '未知课程'} · ${typeLabels[doc.type] || '文档'} · ${this.formatDate(doc.createdAt)}`;
        document.getElementById('doc-word-count').textContent = `${this.countWords(doc.content)} 字`;
        document.getElementById('doc-text').textContent = doc.content;

        // 加载 AI 结果
        const results = await StudyDB.getResultsByDocument(docId);
        results.sort((a, b) => b.createdAt - a.createdAt);
        this.state.aiResults = results;
        this.renderResults(results);

        // 更新按钮状态
        const hasContent = doc.content.trim().length > 0;
        document.getElementById('gen-outline-btn').disabled = !hasContent;
        document.getElementById('gen-exam-btn').disabled = !hasContent;
        document.getElementById('gen-practice-btn').disabled = !hasContent;
        document.getElementById('mistake-input').disabled = !hasContent;
        document.getElementById('analyze-mistakes-btn').disabled = !hasContent;
    },

    renderResults(results) {
        const container = document.getElementById('doc-results');
        if (results.length === 0) {
            container.innerHTML = `
                <div class="card" style="padding:32px;text-align:center;color:var(--text-muted);">
                    <p style="font-size:2rem;margin-bottom:8px;">🤖</p>
                    <p>点击上方按钮，让 AI 帮你整理知识大纲或提取考试重点</p>
                </div>
            `;
            return;
        }

        const typeNames = { outline: '📋 知识大纲', exam: '🎯 考试重点', practice: '✍️ 练习题', 'mistake-analysis': '🔍 错题分析' };
        const typeColors = { outline: 'var(--primary)', exam: '#D97706', practice: '#059669', 'mistake-analysis': '#7C3AED' };

        container.innerHTML = results.map(r => `
            <div class="result-card" data-id="${r.id}">
                <div class="card-header">
                    <span class="result-type" style="color:${typeColors[r.type] || 'var(--text-secondary)'}">
                        ${typeNames[r.type] || r.type}
                    </span>
                    <span class="result-time">${this.formatDate(r.createdAt)}</span>
                </div>
                ${r.userInput ? `
                <div style="padding:12px 20px;background:#F0FDF4;border-bottom:1px solid var(--border);font-size:0.85rem;">
                    <strong style="color:var(--text);">你的错题：</strong>
                    <p style="color:var(--text-secondary);margin-top:4px;white-space:pre-wrap;">${this.escapeHtml(r.userInput)}</p>
                </div>
                ` : ''}
                <div class="result-content markdown-body">
                    ${marked.parse(r.content)}
                </div>
            </div>
        `).join('');
    },

    /* ========== AI 生成 ========== */
    async handleGenerate(type) {
        if (!StudyAI.hasKey()) {
            this.showToast('请先在设置中配置 API Key', 'error');
            this.openModal('modal-settings');
            return;
        }

        const doc = await StudyDB.getDocument(this.state.docId);
        if (!doc || !doc.content.trim()) {
            this.showToast('资料内容为空', 'error');
            return;
        }

        const course = await StudyDB.getCourse(doc.courseId);

        // 插入 loading
        const container = document.getElementById('doc-results');
        const loadingTexts = {
            outline: '正在生成知识大纲...',
            exam: '正在提取考试重点...',
            practice: '正在生成练习题...'
        };
        const loadingHtml = `
            <div class="card" style="padding:32px;">
                <div class="loading">
                    <div class="spinner"></div>
                    <p>${loadingTexts[type] || '正在处理...'}</p>
                    <p style="font-size:0.78rem;color:var(--text-muted);">首次生成可能需要 10-30 秒</p>
                </div>
            </div>
        `;
        container.innerHTML = loadingHtml;

        try {
            let content;
            if (type === 'outline') {
                content = await StudyAI.generateOutline(doc.content, course?.name, doc.title);
            } else if (type === 'exam') {
                content = await StudyAI.generateExamPoints(doc.content, course?.name, doc.title);
            } else if (type === 'practice') {
                content = await StudyAI.generatePractice(doc.content, course?.name, doc.title);
            }

            // 保存结果
            const resultId = await StudyDB.addResult({
                documentId: doc.id,
                courseId: doc.courseId,
                type,
                content,
                model: StudyAI.getModel()
            });

            // 重新加载结果
            const results = await StudyDB.getResultsByDocument(doc.id);
            results.sort((a, b) => b.createdAt - a.createdAt);
            this.state.aiResults = results;
            this.renderResults(results);

            const toastTexts = {
                outline: '知识大纲已生成',
                exam: '考试重点已提取',
                practice: '练习题已生成'
            };
            this.showToast(toastTexts[type] || '已完成', 'success');

            // 滚动到结果区域
            container.scrollIntoView({ behavior: 'smooth', block: 'start' });

        } catch (err) {
            this.showToast(`生成失败：${err.message}`, 'error');
            // 恢复之前的结果
            this.renderResults(this.state.aiResults);
        }
    },

    /* ========== 错题分析 ========== */
    async handleAnalyzeMistakes() {
        if (!StudyAI.hasKey()) {
            this.showToast('请先在设置中配置 API Key', 'error');
            this.openModal('modal-settings');
            return;
        }

        const mistakes = document.getElementById('mistake-input').value.trim();
        if (!mistakes) {
            this.showToast('请先输入你的错题或疑问', 'error');
            return;
        }

        const doc = await StudyDB.getDocument(this.state.docId);
        if (!doc || !doc.content.trim()) {
            this.showToast('资料内容为空', 'error');
            return;
        }

        const course = await StudyDB.getCourse(doc.courseId);
        const container = document.getElementById('doc-results');

        // 插入 loading
        container.innerHTML = `
            <div class="card" style="padding:32px;">
                <div class="loading">
                    <div class="spinner"></div>
                    <p>正在分析错题...</p>
                    <p style="font-size:0.78rem;color:var(--text-muted);">可能需要 10-20 秒</p>
                </div>
            </div>
        `;

        try {
            const content = await StudyAI.analyzeMistakes(
                doc.content, course?.name, doc.title, mistakes
            );

            await StudyDB.addResult({
                documentId: doc.id,
                courseId: doc.courseId,
                type: 'mistake-analysis',
                content,
                userInput: mistakes,
                model: StudyAI.getModel()
            });

            // 重新加载结果
            const results = await StudyDB.getResultsByDocument(doc.id);
            results.sort((a, b) => b.createdAt - a.createdAt);
            this.state.aiResults = results;
            this.renderResults(results);

            // 清空输入
            document.getElementById('mistake-input').value = '';
            this.showToast('错题分析完成，加油 💪', 'success');

            container.scrollIntoView({ behavior: 'smooth', block: 'start' });

        } catch (err) {
            this.showToast(`分析失败：${err.message}`, 'error');
            this.renderResults(this.state.aiResults);
        }
    },

    /* ========== 历史记录 ========== */
    async loadHistory() {
        const results = await StudyDB.getAllResults();
        results.sort((a, b) => b.createdAt - a.createdAt);

        // 获取关联信息
        const docs = await StudyDB.getAllDocuments();
        const courses = await StudyDB.getAllCourses();
        const docMap = {};
        docs.forEach(d => docMap[d.id] = d);
        const courseMap = {};
        courses.forEach(c => courseMap[c.id] = c);

        const list = document.getElementById('history-list');
        const empty = document.getElementById('empty-history');

        if (results.length === 0) {
            list.innerHTML = '';
            empty.style.display = 'block';
            return;
        }

        empty.style.display = 'none';

        const typeNames = { outline: '知识大纲', exam: '考试重点', practice: '练习题', 'mistake-analysis': '错题分析' };

        list.innerHTML = results.map(r => {
            const doc = docMap[r.documentId];
            const course = courseMap[r.courseId];
            const preview = r.content.replace(/[#*`\n]/g, ' ').trim().slice(0, 100);
            return `
                <div class="history-item" data-doc-id="${r.documentId}" data-course-id="${r.courseId}">
                    <div class="history-item-top">
                        <span class="history-type ${r.type === 'exam' ? 'exam' : r.type === 'practice' ? 'practice' : r.type === 'mistake-analysis' ? 'mistake-analysis' : ''}">${typeNames[r.type] || r.type}</span>
                        <span class="history-course">${course ? this.escapeHtml(course.name) : '未知课程'}</span>
                        <span class="history-time" style="margin-left:auto;">${this.formatDate(r.createdAt)}</span>
                    </div>
                    <div class="history-title">${doc ? this.escapeHtml(doc.title) : '（已删除的文档）'}</div>
                    <div class="history-preview">${this.escapeHtml(preview)}…</div>
                </div>
            `;
        }).join('');

        list.querySelectorAll('.history-item').forEach(item => {
            item.addEventListener('click', () => {
                const docId = Number(item.dataset.docId);
                const courseId = Number(item.dataset.courseId);
                this.switchView('document', { docId, courseId });
            });
        });
    },

    /* ========== 上传 ========== */
    openUploadModal() {
        document.getElementById('doc-title-input').value = '';
        document.getElementById('doc-text-input').value = '';
        document.getElementById('file-input').value = '';
        this.state.selectedFile = null;
        const zone = document.getElementById('upload-zone');
        zone.classList.remove('has-file');
        zone.innerHTML = `
            <div class="upload-icon">📤</div>
            <p class="upload-text">点击上传或拖拽文件到这里</p>
            <p class="upload-hint">支持 .txt、.pdf、.md 格式</p>
        `;
        this.openModal('modal-upload');
    },

    handleFileSelect(file) {
        const validTypes = ['.txt', '.pdf', '.md'];
        const ext = '.' + file.name.split('.').pop().toLowerCase();
        if (!validTypes.includes(ext)) {
            this.showToast('仅支持 .txt、.pdf、.md 格式', 'error');
            return;
        }

        this.state.selectedFile = file;
        const zone = document.getElementById('upload-zone');
        zone.classList.add('has-file');
        zone.innerHTML = `
            <div style="font-size:1.5rem;">📎</div>
            <p class="file-name">${file.name}</p>
            <p style="font-size:0.78rem;color:var(--text-muted);">(${(file.size / 1024).toFixed(1)} KB)</p>
        `;

        // 自动填入标题
        const titleInput = document.getElementById('doc-title-input');
        if (!titleInput.value.trim()) {
            titleInput.value = file.name.replace(/\.[^/.]+$/, '');
        }
    },

    async handleSaveDocument() {
        const title = document.getElementById('doc-title-input').value.trim();
        const pastedText = document.getElementById('doc-text-input').value.trim();
        const file = this.state.selectedFile;

        if (!title) {
            this.showToast('请输入资料标题', 'error');
            return;
        }

        if (!file && !pastedText) {
            this.showToast('请上传文件或粘贴文本内容', 'error');
            return;
        }

        let content = '';
        let docType = 'txt';

        try {
            if (file) {
                const ext = file.name.split('.').pop().toLowerCase();
                if (ext === 'txt' || ext === 'md') {
                    content = await file.text();
                    docType = ext;
                } else if (ext === 'pdf') {
                    this.showToast('正在解析 PDF...', 'success');
                    content = await this.extractPDFText(file);
                    docType = 'pdf';
                }
            } else {
                content = pastedText;
                docType = 'txt';
            }
        } catch (err) {
            this.showToast(`文件解析失败：${err.message}`, 'error');
            return;
        }

        if (!content.trim()) {
            this.showToast('未能提取到文本内容', 'error');
            return;
        }

        const docId = await StudyDB.addDocument({
            courseId: this.state.courseId,
            title,
            type: docType,
            content,
            fileName: file?.name || '',
            fileSize: file?.size || 0
        });

        await StudyDB.updateCourseDocCount(this.state.courseId);

        this.closeModal('modal-upload');
        this.showToast(`已保存「${title}」`, 'success');
        this.loadCourseDetail(this.state.courseId);
    },

    async extractPDFText(file) {
        if (!window.pdfjsLib) {
            throw new Error('PDF 解析库未加载，请检查网络连接');
        }

        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        let text = '';

        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            text += content.items.map(item => item.str).join(' ') + '\n';
        }

        return text.trim() || '（PDF 未能提取到文本，可能为扫描件）';
    },

    /* ========== 设置 ========== */
    handleSaveSettings() {
        const key = document.getElementById('api-key-input').value.trim();
        const model = document.getElementById('api-model-select').value;

        if (!key) {
            this.showToast('请输入 API Key', 'error');
            return;
        }

        StudyAI.setKey(key);
        StudyAI.setModel(model);
        this.closeModal('modal-settings');
        this.showToast('设置已保存', 'success');
    },

    /* ========== 模态框 ========== */
    openModal(id) {
        document.getElementById(id + '-overlay').classList.add('active');
    },

    closeModal(id) {
        document.getElementById(id + '-overlay').classList.remove('active');
    },

    showConfirm(text, callback) {
        document.getElementById('confirm-text').textContent = text;
        this.state.confirmCallback = callback;
        this.openModal('modal-confirm');
    },

    /* ========== Toast ========== */
    showToast(message, type = 'info') {
        const container = document.getElementById('toast-container');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        container.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(8px)';
            toast.style.transition = 'all 0.3s ease';
            setTimeout(() => toast.remove(), 300);
        }, 2500);
    },

    /* ========== 工具函数 ========== */
    formatDate(ts) {
        if (!ts) return '';
        const d = new Date(ts);
        const now = new Date();
        const diff = now - d;
        if (diff < 60000) return '刚刚';
        if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
        if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
        if (diff < 604800000) return `${Math.floor(diff / 86400000)} 天前`;
        return `${d.getMonth() + 1}/${d.getDate()}`;
    },

    countWords(text) {
        if (!text) return 0;
        const cn = (text.match(/[一-鿿]/g) || []).length;
        const en = (text.match(/[a-zA-Z]+/g) || []).length;
        return cn + en;
    },

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
};

/* ========== 启动 ========== */
document.addEventListener('DOMContentLoaded', () => App.init());
