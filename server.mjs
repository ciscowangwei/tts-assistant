import http from 'http';
import { exec } from 'child_process';
import { randomBytes } from 'crypto';
import { createReadStream, existsSync } from 'fs';

import path from 'path';

const PORT = 8099;
const OUTPUT_DIR = path.join(process.env.HOME, 'Downloads/tts');
const TALK_PY = '/Users/joviwang/projects/python-clients/scripts/tts/talk.py';

// 复用你已有的 CORS 代理配置
const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
};

http.createServer((req, res) => {
    Object.entries(CORS_HEADERS).forEach(([k, v]) => res.setHeader(k, v));

    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    if (req.method !== 'POST' || req.url !== '/tts') {
        res.writeHead(404); res.end('Not found'); return;
    }

    if (req.method === 'GET' && req.url.startsWith('/files/')) {
        const filename = path.basename(req.url);           // 防路径穿越
        const filePath = path.join(OUTPUT_DIR, filename);
        if (!existsSync(filePath)) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
        createReadStream(filePath).pipe(res);
        return;
    }

    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
        try {
            const { text, voice = 'Magpie-Multilingual.EN-US.Aria', languageCode = 'en-US' } = JSON.parse(body);

            if (!text) { res.writeHead(400); res.end(JSON.stringify({ error: 'text is required' })); return; }

            // 生成唯一文件名
            const filename = `audio${Date.now()}-${randomBytes(3).toString('hex')}.mp3`;
            const outputPath = path.join(OUTPUT_DIR, filename);

            const cmd = [
                `python ${JSON.stringify(TALK_PY)}`, 
                '--server grpc.nvcf.nvidia.com:443 --use-ssl',
                '--metadata function-id "877104f7-e885-42b9-8de8-f6e4c6303969"',
                '--metadata authorization "Bearer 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"',
                `--language-code ${languageCode}`,
                `--text ${JSON.stringify(text)}`,      // JSON.stringify 自动处理引号转义
                `--voice ${JSON.stringify(voice)}`,
                `--output ${JSON.stringify(OUTPUT_DIR)}/${filename}`
            ].join(' \\\n    ');

            console.log('▶ 执行 TTS:', cmd);

            exec(cmd, { cwd: process.env.HOME }, (err, stdout, stderr) => {
                if (err) {
                    console.error('TTS 失败:', stderr);
                    res.writeHead(500);
                    res.end(JSON.stringify({ error: stderr || err.message }));
                    return;
                }
                console.log('✅ TTS 完成:', outputPath);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ filename, path: outputPath }));
            });

        } catch (e) {
            res.writeHead(400); res.end(JSON.stringify({ error: e.message }));
        }
    });

}).listen(PORT, () => console.log(`TTS server running on :${PORT}`));