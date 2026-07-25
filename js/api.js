/* ===== DeepSeek API 封装 ===== */
const API_URL = 'https://api.deepseek.com/v1/chat/completions';

const StudyAI = {
    _key: '',
    _model: 'deepseek-v4-flash',

    init() {
        this._key = localStorage.getItem('ds_api_key') || '';
        this._model = localStorage.getItem('ds_model') || 'deepseek-v4-flash';
        // 迁移旧模型名（2026-07-24 停用）
        if (this._model === 'deepseek-chat' || this._model === 'deepseek-reasoner') {
            this._model = 'deepseek-v4-flash';
            localStorage.setItem('ds_model', 'deepseek-v4-flash');
        }
    },

    getKey() { return this._key; },
    getModel() { return this._model; },

    setKey(key) {
        this._key = key;
        localStorage.setItem('ds_api_key', key);
    },

    setModel(model) {
        this._model = model;
        localStorage.setItem('ds_model', model);
    },

    hasKey() { return !!this._key; },

    async chat(messages) {
        if (!this._key) throw new Error('请先设置 API Key');

        const res = await fetch(API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this._key}`
            },
            body: JSON.stringify({
                model: this._model,
                messages,
                temperature: 0.7,
                max_tokens: 4096,
                stream: false
            })
        });

        if (!res.ok) {
            let msg = `API 请求失败 (${res.status})`;
            try {
                const err = await res.json();
                if (err.error?.message) msg = err.error.message;
            } catch {}
            throw new Error(msg);
        }

        const data = await res.json();
        return data.choices[0].message.content;
    },

    // 生成知识大纲
    async generateOutline(content, courseName, docTitle) {
        const systemPrompt = `你是一个大学课程学习助手，擅长帮助学生梳理知识体系。请用中文回答，使用 Markdown 格式输出，结构清晰，层级分明。`;

        const userPrompt = `请为以下课程资料生成一份完整的知识大纲。

课程：${courseName || '未命名课程'}
资料标题：${docTitle || '未命名资料'}

资料内容：
${content.slice(0, 15000)}

要求：
1. 按章节 / 模块梳理知识结构
2. 标注每个部分的核心概念
3. 标注重点和难点 📌
4. 给出知识点之间的联系
5. 使用 Markdown 标题层级

请直接输出大纲，不需要额外说明。`;

        return this.chat([
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
        ]);
    },

    // 提取考试重点
    async generateExamPoints(content, courseName, docTitle) {
        const systemPrompt = `你是一个大学课程备考专家，深谙各专业考试出题规律。请用中文回答，使用 Markdown 格式输出，重点突出，实用性强。`;

        const userPrompt = `请为以下课程资料提取考试重点。

课程：${courseName || '未命名课程'}
资料标题：${docTitle || '未命名资料'}

资料内容：
${content.slice(0, 15000)}

要求：
1. 🎯 核心考点：列出最可能考的知识点
2. 📝 常见题型：每个考点可能的考查方式（选择/简答/论述/计算等）
3. 🔑 必背概念：需要熟记的定义、公式、理论
4. ⚠️ 易错点提醒：学生最容易出错的地方
5. 💡 复习建议：如何高效复习这部分内容

请直接输出考试重点，不需要额外说明。`;

        return this.chat([
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
        ]);
    },

    // 生成练习题
    async generatePractice(content, courseName, docTitle) {
        const systemPrompt = `你是一个大学课程出题专家，擅长根据学习内容设计高质量练习题。请用中文回答，使用 Markdown 格式输出，题目设计合理，难度递进。`;

        const userPrompt = `请根据以下课程资料设计一套练习题。

课程：${courseName || '未命名课程'}
资料标题：${docTitle || '未命名资料'}

资料内容：
${content.slice(0, 15000)}

要求：
1. 包含多种题型：选择题（至少 3 道）、填空题（至少 2 道）、简答题（至少 2 道）
2. 标注每道题的难度等级：⭐ 基础 / ⭐⭐ 进阶 / ⭐⭐⭐ 挑战
3. 选择题和填空题提供参考答案
4. 简答题提供答题要点
5. 题目总量 8-12 道，覆盖核心知识点

请直接输出练习题，不需要额外说明。`;

        return this.chat([
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
        ]);
    },

    // 错题分析
    async analyzeMistakes(content, courseName, docTitle, mistakes) {
        const systemPrompt = `你是一个耐心细致的大学课程辅导老师，擅长帮助学生分析错题、查漏补缺。请用中文回答，使用 Markdown 格式输出，语气鼓励、分析到位。`;

        const userPrompt = `学生提供了以下错题或疑问，请结合课程资料进行分析辅导。

课程：${courseName || '未命名课程'}
资料标题：${docTitle || '未命名资料'}

课程资料内容：
${content.slice(0, 12000)}

学生的错题 / 疑问：
${mistakes}

请逐条分析：
1. ✅ 正确解法：每道题应该怎么做
2. ❌ 错误原因：为什么会出错（概念不清、粗心大意、审题偏差等）
3. 📖 相关知识：涉及哪些知识点，在资料中对应哪里
4. 📌 复习建议：针对性地建议如何巩固

用 Markdown 格式输出，对学生要有耐心和鼓励。`;

        return this.chat([
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
        ]);
    }
};
