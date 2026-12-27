// أُوقفت: كانت دالة اختبار مؤقتة ترسل رسائل واتساب من رقم المدرسة بمفتاح مكتوب في الكود
Deno.serve(() => new Response(JSON.stringify({ error: 'disabled' }), { status: 410, headers: { 'Content-Type': 'application/json' } }));
