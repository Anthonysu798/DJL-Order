// The opening in each of those languages. Loaded only when somebody picks one.
export interface Opening {
  readonly how: string; readonly keep: string; readonly questions: string; readonly signIn: string; readonly add: string;
  readonly title: string; readonly lead: string; readonly try: string; readonly guest: string; readonly owner: string;
}
export const OPENINGS: Readonly<Record<string, Opening>> = {
  ar: {
    how: "كيف يعمل", keep: "ما يبقى لك", questions: "الأسئلة", signIn: "تسجيل الدخول", add: "أضف مطعمك", try: "جرّب طلبًا",
    title: "طلبات من ChatGPT و Claude، بلا عمولة", lead: "يطلب الناس الطعام في محادثة، فيصل الطلب إلى جهازك اللوحي بأسعار قائمتك.", guest: "كُل بسعر المطعم، زائد دولار واحد", owner: "كل عملية بيع لك. لا نأخذ أي عمولة أبدًا.",
  },
  bn: {
    how: "কীভাবে কাজ করে", keep: "আপনার কাছে যা থাকে", questions: "প্রশ্ন", signIn: "সাইন ইন", add: "আপনার রেস্তোরাঁ যোগ করুন", try: "একটি অর্ডার করে দেখুন",
    title: "ChatGPT ও Claude থেকে অর্ডার, কোনো কমিশন ছাড়া", lead: "মানুষ চ্যাটে খাবার চায়। অর্ডার আসে আপনার ট্যাবলেটে, আপনার নিজের মেনুর দামে।", guest: "রেস্তোরাঁর দামেই খান, সঙ্গে মাত্র $1", owner: "প্রতিটি বিক্রি আপনার। আমরা কখনও কমিশন নিই না।",
  },
  nl: {
    how: "Hoe het werkt", keep: "Wat u overhoudt", questions: "Vragen", signIn: "Inloggen", add: "Restaurant toevoegen", try: "Probeer een bestelling",
    title: "Bestellingen uit ChatGPT en Claude, zonder commissie", lead: "Mensen vragen om eten in een chat. De bestelling komt op uw tablet, tegen uw eigen menuprijzen.", guest: "Eet voor de prijs van het restaurant, plus $1", owner: "Elke verkoop is van u. Wij nemen nooit commissie.",
  },
  fil: {
    how: "Paano ito gumagana", keep: "Ang matitira sa iyo", questions: "Mga tanong", signIn: "Mag-sign in", add: "Idagdag ang restaurant mo", try: "Subukan ang order",
    title: "Mga order mula sa ChatGPT at Claude, walang komisyon", lead: "Humihingi ng pagkain ang mga tao sa chat. Dumarating ang order sa tablet mo, sa sarili mong presyo sa menu.", guest: "Kumain sa presyo ng restaurant, dagdag $1 lang", owner: "Sa iyo ang bawat benta. Hindi kami kumukuha ng komisyon.",
  },
  de: {
    how: "So funktioniert es", keep: "Was Ihnen bleibt", questions: "Fragen", signIn: "Anmelden", add: "Restaurant hinzufügen", try: "Bestellung testen",
    title: "Bestellungen aus ChatGPT und Claude, ohne Provision", lead: "Menschen fragen im Chat nach Essen. Die Bestellung landet auf Ihrem Tablet, zu Ihren eigenen Preisen.", guest: "Essen zum Preis des Restaurants, plus 1 $", owner: "Jeder Verkauf gehört Ihnen. Wir nehmen nie Provision.",
  },
  el: {
    how: "Πώς λειτουργεί", keep: "Τι σας μένει", questions: "Ερωτήσεις", signIn: "Σύνδεση", add: "Προσθέστε το εστιατόριό σας", try: "Δοκιμάστε μια παραγγελία",
    title: "Παραγγελίες από ChatGPT και Claude, χωρίς προμήθεια", lead: "Οι πελάτες ζητούν φαγητό σε μια συνομιλία. Η παραγγελία φτάνει στο τάμπλετ σας, στις δικές σας τιμές.", guest: "Φάτε στην τιμή του εστιατορίου, συν $1", owner: "Κάθε πώληση είναι δική σας. Δεν παίρνουμε ποτέ προμήθεια.",
  },
  gu: {
    how: "કેવી રીતે કામ કરે છે", keep: "તમારી પાસે શું રહે છે", questions: "પ્રશ્નો", signIn: "સાઇન ઇન", add: "તમારી રેસ્ટોરન્ટ ઉમેરો", try: "ઓર્ડર અજમાવો",
    title: "ChatGPT અને Claude તરફથી ઓર્ડર, કોઈ કમિશન વિના", lead: "લોકો ચેટમાં ખાવાનું માંગે છે. ઓર્ડર તમારા ટેબ્લેટ પર આવે છે, તમારા પોતાના મેનૂના ભાવે.", guest: "રેસ્ટોરન્ટના ભાવે જમો, ઉપર માત્ર $1", owner: "દરેક વેચાણ તમારું. અમે ક્યારેય કમિશન લેતા નથી.",
  },
  he: {
    how: "איך זה עובד", keep: "מה נשאר לך", questions: "שאלות", signIn: "כניסה", add: "הוספת המסעדה שלך", try: "לנסות הזמנה",
    title: "הזמנות מ-ChatGPT ומ-Claude, בלי עמלה", lead: "אנשים מבקשים אוכל בצ׳אט. ההזמנה מגיעה לטאבלט שלך, במחירי התפריט שלך.", guest: "לאכול במחיר של המסעדה, ועוד דולר אחד", owner: "כל מכירה שלך. אנחנו אף פעם לא לוקחים עמלה.",
  },
  hi: {
    how: "यह कैसे काम करता है", keep: "आपके पास क्या बचता है", questions: "सवाल", signIn: "साइन इन", add: "अपना रेस्टोरेंट जोड़ें", try: "एक ऑर्डर आज़माएँ",
    title: "ChatGPT और Claude से ऑर्डर, बिना कमीशन", lead: "लोग चैट में खाना माँगते हैं। ऑर्डर आपके टैबलेट पर आता है, आपके अपने मेन्यू के दाम पर।", guest: "रेस्टोरेंट के दाम पर खाएँ, ऊपर सिर्फ़ $1", owner: "हर बिक्री आपकी। हम कभी कमीशन नहीं लेते।",
  },
  id: {
    how: "Cara kerjanya", keep: "Yang Anda simpan", questions: "Pertanyaan", signIn: "Masuk", add: "Tambahkan restoran Anda", try: "Coba satu pesanan",
    title: "Pesanan dari ChatGPT dan Claude, tanpa komisi", lead: "Orang memesan makanan lewat obrolan. Pesanan masuk ke tablet Anda, dengan harga menu Anda sendiri.", guest: "Makan dengan harga restoran, tambah $1", owner: "Setiap penjualan milik Anda. Kami tidak pernah mengambil komisi.",
  },
  it: {
    how: "Come funziona", keep: "Quanto ti resta", questions: "Domande", signIn: "Accedi", add: "Aggiungi il tuo ristorante", try: "Prova un ordine",
    title: "Ordini da ChatGPT e Claude, senza commissioni", lead: "Le persone chiedono da mangiare in una chat. L’ordine arriva sul tuo tablet, ai prezzi del tuo menù.", guest: "Mangia al prezzo del ristorante, più 1 $", owner: "Ogni vendita è tua. Non prendiamo mai commissioni.",
  },
  ja: {
    how: "仕組み", keep: "手元に残る金額", questions: "よくある質問", signIn: "ログイン", add: "お店を登録", try: "注文を試す",
    title: "ChatGPT と Claude からの注文を、手数料ゼロで", lead: "お客様はチャットで料理を頼むだけ。注文はお店のメニュー価格のまま、タブレットに届きます。", guest: "お店の価格に、たった1ドルで", owner: "売上はすべてお店のもの。手数料はいただきません。",
  },
  ko: {
    how: "이용 방법", keep: "남는 금액", questions: "질문", signIn: "로그인", add: "식당 등록하기", try: "주문 체험하기",
    title: "ChatGPT와 Claude에서 오는 주문, 수수료 없이", lead: "손님은 채팅으로 음식을 주문합니다. 주문은 사장님의 메뉴 가격 그대로 태블릿에 도착합니다.", guest: "식당 가격 그대로, 딱 1달러만 더", owner: "모든 매출은 사장님 것. 수수료는 절대 받지 않습니다.",
  },
  fa: {
    how: "چطور کار می‌کند", keep: "آنچه برای شما می‌ماند", questions: "پرسش‌ها", signIn: "ورود", add: "افزودن رستوران شما", try: "یک سفارش را امتحان کنید",
    title: "سفارش از ChatGPT و Claude، بدون کمیسیون", lead: "مردم در گفتگو غذا می‌خواهند. سفارش با قیمت منوی خودتان به تبلت شما می‌رسد.", guest: "با قیمت خود رستوران بخورید، به‌علاوه ۱ دلار", owner: "هر فروش مال شماست. ما هرگز کمیسیون نمی‌گیریم.",
  },
  pl: {
    how: "Jak to działa", keep: "Ile zostaje u Ciebie", questions: "Pytania", signIn: "Zaloguj się", add: "Dodaj swoją restaurację", try: "Wypróbuj zamówienie",
    title: "Zamówienia z ChatGPT i Claude, bez prowizji", lead: "Ludzie zamawiają jedzenie na czacie. Zamówienie trafia na Twój tablet, w cenach z Twojego menu.", guest: "Jedz w cenie restauracji, plus 1 $", owner: "Każda sprzedaż jest Twoja. Nigdy nie bierzemy prowizji.",
  },
  pt: {
    how: "Como funciona", keep: "Quanto fica com você", questions: "Perguntas", signIn: "Entrar", add: "Adicionar seu restaurante", try: "Experimente um pedido",
    title: "Pedidos do ChatGPT e do Claude, sem comissão", lead: "As pessoas pedem comida em um chat. O pedido chega no seu tablet, com os preços do seu cardápio.", guest: "Coma pelo preço do restaurante, mais $1", owner: "Cada venda é sua. Nunca cobramos comissão.",
  },
  pa: {
    how: "ਇਹ ਕਿਵੇਂ ਕੰਮ ਕਰਦਾ ਹੈ", keep: "ਤੁਹਾਡੇ ਕੋਲ ਕੀ ਬਚਦਾ ਹੈ", questions: "ਸਵਾਲ", signIn: "ਸਾਈਨ ਇਨ", add: "ਆਪਣਾ ਰੈਸਟੋਰੈਂਟ ਜੋੜੋ", try: "ਇੱਕ ਆਰਡਰ ਅਜ਼ਮਾਓ",
    title: "ChatGPT ਅਤੇ Claude ਤੋਂ ਆਰਡਰ, ਬਿਨਾਂ ਕਮਿਸ਼ਨ", lead: "ਲੋਕ ਚੈਟ ਵਿੱਚ ਖਾਣਾ ਮੰਗਦੇ ਹਨ। ਆਰਡਰ ਤੁਹਾਡੇ ਟੈਬਲੇਟ ਤੇ ਆਉਂਦਾ ਹੈ, ਤੁਹਾਡੇ ਆਪਣੇ ਮੀਨੂ ਦੀਆਂ ਕੀਮਤਾਂ ਤੇ।", guest: "ਰੈਸਟੋਰੈਂਟ ਦੀ ਕੀਮਤ ਤੇ ਖਾਓ, ਉੱਪਰ ਸਿਰਫ਼ $1", owner: "ਹਰ ਵਿਕਰੀ ਤੁਹਾਡੀ। ਅਸੀਂ ਕਦੇ ਕਮਿਸ਼ਨ ਨਹੀਂ ਲੈਂਦੇ।",
  },
  ro: {
    how: "Cum funcționează", keep: "Ce îți rămâne", questions: "Întrebări", signIn: "Autentificare", add: "Adaugă restaurantul tău", try: "Încearcă o comandă",
    title: "Comenzi din ChatGPT și Claude, fără comision", lead: "Oamenii cer mâncare într-un chat. Comanda ajunge pe tableta ta, la prețurile din meniul tău.", guest: "Mănâncă la prețul restaurantului, plus 1 $", owner: "Fiecare vânzare e a ta. Nu luăm niciodată comision.",
  },
  ru: {
    how: "Как это работает", keep: "Сколько остаётся вам", questions: "Вопросы", signIn: "Войти", add: "Добавить ресторан", try: "Попробовать заказ",
    title: "Заказы из ChatGPT и Claude, без комиссии", lead: "Люди просят еду в чате. Заказ приходит на ваш планшет по ценам вашего меню.", guest: "Ешьте по цене ресторана плюс 1 $", owner: "Каждая продажа ваша. Мы никогда не берём комиссию.",
  },
  es: {
    how: "Cómo funciona", keep: "Lo que te queda", questions: "Preguntas", signIn: "Iniciar sesión", add: "Agrega tu restaurante", try: "Prueba un pedido",
    title: "Pedidos de ChatGPT y Claude, sin comisión", lead: "La gente pide comida en un chat. El pedido llega a tu tableta, con los precios de tu menú.", guest: "Come al precio del restaurante, más $1", owner: "Cada venta es tuya. Nunca cobramos comisión.",
  },
  sw: {
    how: "Jinsi inavyofanya kazi", keep: "Kinachobaki kwako", questions: "Maswali", signIn: "Ingia", add: "Ongeza mgahawa wako", try: "Jaribu oda",
    title: "Oda kutoka ChatGPT na Claude, bila kamisheni", lead: "Watu huomba chakula kwenye mazungumzo. Oda hufika kwenye tableti yako, kwa bei za menyu yako.", guest: "Kula kwa bei ya mgahawa, ongeza $1", owner: "Kila mauzo ni yako. Hatuchukui kamisheni kamwe.",
  },
  sv: {
    how: "Så fungerar det", keep: "Vad du behåller", questions: "Frågor", signIn: "Logga in", add: "Lägg till din restaurang", try: "Prova en beställning",
    title: "Beställningar från ChatGPT och Claude, utan provision", lead: "Folk ber om mat i en chatt. Beställningen landar på din surfplatta, till dina egna menypriser.", guest: "Ät till restaurangens pris, plus 1 $", owner: "Varje försäljning är din. Vi tar aldrig provision.",
  },
  ta: {
    how: "எப்படி வேலை செய்கிறது", keep: "உங்களிடம் மீதமாவது", questions: "கேள்விகள்", signIn: "உள்நுழைக", add: "உங்கள் உணவகத்தைச் சேர்க்கவும்", try: "ஒரு ஆர்டரை முயற்சிக்கவும்",
    title: "ChatGPT மற்றும் Claude ஆர்டர்கள், கமிஷன் இல்லாமல்", lead: "மக்கள் அரட்டையில் உணவு கேட்கிறார்கள். ஆர்டர் உங்கள் மெனு விலையிலேயே உங்கள் டேப்லெட்டுக்கு வருகிறது.", guest: "உணவகத்தின் விலையில் சாப்பிடுங்கள், கூடுதலாக $1 மட்டும்", owner: "ஒவ்வொரு விற்பனையும் உங்களுடையது. நாங்கள் கமிஷன் வாங்குவதே இல்லை.",
  },
  th: {
    how: "วิธีการทำงาน", keep: "เงินที่เหลือถึงคุณ", questions: "คำถาม", signIn: "เข้าสู่ระบบ", add: "เพิ่มร้านของคุณ", try: "ลองสั่งดู",
    title: "รับออเดอร์จาก ChatGPT และ Claude ไม่มีค่าคอมมิชชัน", lead: "ลูกค้าสั่งอาหารในแชต ออเดอร์เข้าแท็บเล็ตของคุณ ในราคาตามเมนูของร้าน", guest: "กินในราคาร้าน บวกแค่ $1", owner: "ทุกยอดขายเป็นของคุณ เราไม่เก็บค่าคอมมิชชันเลย",
  },
  tr: {
    how: "Nasıl çalışır", keep: "Size kalan", questions: "Sorular", signIn: "Giriş yap", add: "Restoranınızı ekleyin", try: "Bir sipariş deneyin",
    title: "ChatGPT ve Claude’dan siparişler, komisyonsuz", lead: "İnsanlar sohbette yemek ister. Sipariş, kendi menü fiyatlarınızla tabletinize düşer.", guest: "Restoranın fiyatına yiyin, artı 1 $", owner: "Her satış sizin. Asla komisyon almayız.",
  },
  uk: {
    how: "Як це працює", keep: "Скільки лишається вам", questions: "Питання", signIn: "Увійти", add: "Додати ресторан", try: "Спробувати замовлення",
    title: "Замовлення з ChatGPT і Claude, без комісії", lead: "Люди просять їжу в чаті. Замовлення надходить на ваш планшет за цінами вашого меню.", guest: "Їжте за ціною ресторану плюс 1 $", owner: "Кожен продаж ваш. Ми ніколи не беремо комісію.",
  },
  ur: {
    how: "یہ کیسے کام کرتا ہے", keep: "آپ کے پاس کیا بچتا ہے", questions: "سوالات", signIn: "سائن ان", add: "اپنا ریستوران شامل کریں", try: "ایک آرڈر آزمائیں",
    title: "ChatGPT اور Claude سے آرڈر، بغیر کمیشن", lead: "لوگ چیٹ میں کھانا مانگتے ہیں۔ آرڈر آپ کے اپنے مینو کی قیمت پر آپ کے ٹیبلٹ پر آتا ہے۔", guest: "ریستوران کی قیمت پر کھائیں، ساتھ صرف 1 ڈالر", owner: "ہر فروخت آپ کی۔ ہم کبھی کمیشن نہیں لیتے۔",
  },
  vi: {
    how: "Cách hoạt động", keep: "Bạn giữ lại bao nhiêu", questions: "Câu hỏi", signIn: "Đăng nhập", add: "Thêm nhà hàng của bạn", try: "Thử một đơn",
    title: "Đơn hàng từ ChatGPT và Claude, không hoa hồng", lead: "Khách gọi món trong cuộc trò chuyện. Đơn đến máy tính bảng của bạn, đúng giá trên thực đơn của bạn.", guest: "Ăn đúng giá nhà hàng, chỉ thêm $1", owner: "Mọi đơn bán đều là của bạn. Chúng tôi không bao giờ thu hoa hồng.",
  },
};
