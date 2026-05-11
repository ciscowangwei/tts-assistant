(async function() {
    console.log('🛍️ 电商商品核心信息提取启动...');

    var CONFIG = {
        API_URL: 'http://localhost:8089/v1/chat/completions',
        MODEL: 'qwen3.6-35b-4bit',
        MAX_TOKENS: 32768,
        VOICE_LANG: 'en-US',
        TTS_API_URL: 'http://localhost:9880'
    };

    // --- 1. 电商专用深度清洗逻辑 ---
    function extractProductContent() {
        var title = '';
        var titleEl = document.querySelector('h1') || document.querySelector('.product-title');
        if (titleEl) title = titleEl.innerText.trim();
        else title = document.title;

        var price = '';
        var priceEl = document.querySelector('.price-current') || document.querySelector('.price-value');
        if (priceEl) price = priceEl.innerText.trim();
        else price = '价格未找到';

        var specs = '';
        var specContainers = document.querySelectorAll('[id="spec"], [class="spec"], [id="feature"], [class="feature"], .product-description');
        specContainers.forEach(function(el) {
            if (el.innerText.length > 20) {
                specs += el.innerText + '\n';
            }
        });

        if (specs.length < 100) {
            var main = document.querySelector('main') || document.querySelector('#main-content') || document.body;
            var noise = ['nav', 'footer', 'header', 'aside', '.recommendations', '.related-products', '.ad-container'];
            noise.forEach(function(s) {
                document.querySelectorAll(s).forEach(function(el) { el.remove(); });
            });
            specs = main.innerText.substring(0, 5000);
        }

        return '商品名称: ' + title + '\n当前价格: ' + price + '\n详细规格与描述: \n' + specs;
    }

    async function generateTTS(text, voice = 'Magpie-Multilingual.EN-US.Aria') {
        var response = await fetch('http://localhost:8099/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: text,
                voice: voice,
                languageCode: CONFIG.VOICE_LANG   // 'en-US'
            })
        });
    // console.log('🔍 TTS 响应:', await response.json());
        if (!response.ok) {
            var err = await response.json();
            throw new Error('TTS 失败: ' + err.error);
        }
    
        return await response.json();   // { filename, path }
    }
    
    async function summarizeAndSpeak(productText) {
        try {
            // 1. 获取 AI 总结
            var summary = await getAISummary(productText);
            if (!summary) throw new Error('获取总结失败');
            console.log('📝 总结:', summary);
    
            // 2. 生成语音文件
            var ttsResult = await generateTTS(summary);
            ttsResult.summary = summary;
            console.log('🎵 语音文件:', ttsResult.path);
    
            // 3. 播放（可选，浏览器环境）
            // var audio = new Audio('file://' + ttsResult.path);
            // await audio.play();
            // JS 里用 http 地址播放
            // var audio = new Audio('http://localhost:3000/' + ttsResult.filename);
            // audio.play();
    
            return ttsResult;
    
        } catch (e) {
            console.error('❌ 流程失败:', e);
            return null;
        }
    }

    // --- 2. 增强版 AI 请求逻辑 ---
    async function getAISummary(text) {
        var controller = new AbortController();
        var timeoutId = setTimeout(function() { controller.abort(); }, 600000);
    
        try {
            var response = await fetch(CONFIG.API_URL, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify({
                    model: CONFIG.MODEL,
                    max_tokens: CONFIG.MAX_TOKENS,
                    messages: [
                        { 
                            role: 'system', 
                            content: 'You are a professional shopping assistant. Please summarize the provided product information into a smooth, spoken-style guide. Highlight: Product Name, Core Specifications, and Price Highlights. Do not read out HTML tags or meaningless alphanumeric codes. Use a friendly, conversational tone suitable for text-to-speech.Do not include special characters that hinder readability.' 
                        },
                        { role: 'user', content: 'Please summarize this product in english:\n\n' + text }
                    ],
                    temperature: 0.6
                    // ← 移除 enable_thinking，Gemma 4 不需要
                }),
                signal: controller.signal
            });
    
            clearTimeout(timeoutId);
    
            if (!response.ok) {
                throw new Error('服务器响应错误: ' + response.status);
            }
    
            var data = await response.json();
            
            if (data && data.choices && data.choices.length > 0 && data.choices[0].message) {
                return data.choices[0].message.content;  // ← 移除 <think> 清理，Gemma 4 不需要
            } else {
                console.error('AI 响应格式异常:', data);
                throw new Error('AI 返回的数据格式不正确');
            }
        } catch (e) {
            if (e.name === 'AbortError') {
                console.error('❌ 请求超时：本地模型响应时间过长');
            } else {
                console.error('❌ AI调用失败:', e);
            }
            return null;
        }
    }

    // --- 3. GPT-SoVITS 语音输出 ---
    async function speak(text) {
        console.log('🎙️ Requesting GPT-SoVITS TTS...');
        try {
            var finalUrl = CONFIG.TTS_API_URL + '/tts?text=' + encodeURIComponent(text) + '&text_language=en';
            var audio = new Audio(finalUrl);
            audio.play();
            return audio;
        } catch (e) {
            console.error('❌ TTS Error:', e);
            return null;
        }
    }

    // --- 主流程 ---
    var productInfo = extractProductContent();
    console.log('📦 提取到的商品原始信息：', productInfo);

    // var summary = await getAISummary(productInfo);
    var result = await summarizeAndSpeak(productInfo);

    if (result) {
        // var audioPlayer = await speak(summary);
        var audioPlayer = new Audio('http://localhost:3000/' + result.filename);
        audioPlayer.play();
        var overlay = document.createElement('div');
        overlay.style.position = 'fixed';
        overlay.style.top = '20px';
        overlay.style.right = '20px';
        overlay.style.width = '320px';
        overlay.style.background = 'rgba(0,0,0,0.9)';
        overlay.style.color = 'white';
        overlay.style.padding = '20px';
        overlay.style.borderRadius = '12px';
        overlay.style.zIndex = '99999';
        overlay.style.fontFamily = 'sans-serif';
        overlay.style.fontSize = '14px';
        overlay.style.lineHeight = '1.6';
        overlay.style.boxShadow = '0 8px 24px rgba(0,0,0,0.5)';
        overlay.style.border = '1px solid #fbca03';
        
        overlay.innerHTML = '<div style="color:#fbca03;font-weight:bold;margin-bottom:10px;">🛍️ AI Product Broadcast...</div>' + 
                            '<div style="max-height:400px;overflow-y:auto;">' + result.summary + '</div>' + 
                            '<br><button id="stop-speak" style="background:#ff4444;color:white;border:none;padding:8px;border-radius:6px;cursor:pointer;width:100%;">Stop Voice</button>';
        
        document.body.appendChild(overlay);
        document.getElementById('stop-speak').onclick = function() {
            if (audioPlayer) audioPlayer.pause();
            overlay.remove();
        };
    } else {
        alert('AI服务连接失败！\n请确保：\n1. 端口 8080 已开启\n2. 浏览器允许不安全内容 (HTTP)\n3. CORS 插件已开启');
    }
})();
