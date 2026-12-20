// Short, on-screen privacy warning. The setup guide explains the credentials,
// provider options, and loopback transport in detail. Region variants share
// the base wording except Traditional Chinese, which is kept in its script.
const warning = {
  en: 'Your AI provider may receive project data. Keep the token private.',
  de: 'Ihr KI-Anbieter kann Projektdaten erhalten. Geben Sie das Token nicht weiter.',
  fr: 'Votre fournisseur d’IA peut recevoir des données du projet. Gardez le jeton confidentiel.',
  es: 'Tu proveedor de IA podría recibir datos del proyecto. Mantén el token en privado.',
  pt: 'O seu fornecedor de IA pode receber dados do projeto. Mantenha o token em sigilo.',
  ru: 'Поставщик ИИ может получать данные проекта. Никому не передавайте токен.',
  zh: '您的 AI 服务提供商可能会收到项目数据。请妥善保管令牌，不要分享。',
  'zh-HK': '你的 AI 服務供應商可能會收到項目資料。請勿分享權杖。',
  ar: 'قد يتلقى مزوّد الذكاء الاصطناعي بيانات المشروع. احتفظ برمز الوصول سرّيًا.',
  hi: 'आपके एआई प्रदाता को प्रोजेक्ट का डेटा मिल सकता है। टोकन गोपनीय रखें।',
  tr: 'Yapay zekâ sağlayıcınız proje verilerini alabilir. Erişim belirtecini gizli tutun.',
  it: 'Il tuo fornitore di IA potrebbe ricevere i dati del progetto. Mantieni il token riservato.',
  nl: 'Je AI-aanbieder kan projectgegevens ontvangen. Houd het token geheim.',
  pl: 'Twój dostawca AI może otrzymać dane projektu. Nie udostępniaj tokena.',
  cs: 'Poskytovatel AI může obdržet data projektu. Token nikomu nesdělujte.',
  ja: 'AI プロバイダーにプロジェクトデータが送信される場合があります。トークンは共有しないでください。',
  ko: 'AI 제공업체가 프로젝트 데이터를 받을 수 있습니다. 토큰은 다른 사람과 공유하지 마세요.',
  sv: 'Din AI-leverantör kan ta emot projektdata. Håll token hemlig.',
  no: 'AI-leverandøren din kan motta prosjektdata. Hold tilgangstokenet hemmelig.',
  da: 'Din AI-udbyder kan modtage projektdata. Hold adgangstokenet hemmeligt.',
  fi: 'Tekoälypalvelun tarjoaja voi vastaanottaa projektitietoja. Pidä käyttöoikeustunnus salassa.',
  bg: 'Доставчикът на ИИ може да получи данни за проекта. Пазете токена в тайна.',
  hr: 'Vaš pružatelj AI usluge može primiti podatke projekta. Nemojte dijeliti pristupni token.',
  hu: 'Az AI-szolgáltatója megkaphatja a projektadatokat. Tartsa titokban a tokent.',
  id: 'Penyedia AI Anda mungkin menerima data proyek. Jaga kerahasiaan token.',
  ro: 'Furnizorul tău de IA poate primi datele proiectului. Păstrează tokenul confidențial.',
  th: 'ผู้ให้บริการ AI ของคุณอาจได้รับข้อมูลโครงการ โปรดเก็บโทเค็นเป็นความลับ',
  vi: 'Nhà cung cấp AI của bạn có thể nhận dữ liệu dự án. Hãy giữ bí mật mã truy cập.',
  ky: 'Жасалма интеллект кызматын көрсөтүүчү долбоордун маалыматтарын алышы мүмкүн. Токенди эч кимге бербеңиз.',
  et: 'Sinu tehisintellekti teenusepakkuja võib saada projekti andmeid. Hoia pääsutunnus saladuses.',
  bn: 'আপনার এআই সেবাদাতা প্রকল্পের তথ্য পেতে পারে। টোকেনটি গোপন রাখুন।',
  kk: 'Жасанды интеллект қызметін ұсынушы жоба деректерін алуы мүмкін. Токенді құпия сақтаңыз.',
  fil: 'Maaaring makatanggap ng datos ng proyekto ang iyong AI provider. Huwag ibahagi ang token.',
  ur: 'آپ کے اے آئی سروس فراہم کنندہ کو منصوبے کا ڈیٹا مل سکتا ہے۔ ٹوکن کو خفیہ رکھیں۔',
  fa: 'ارائه‌دهندهٔ هوش مصنوعی شما ممکن است داده‌های پروژه را دریافت کند. توکن را محرمانه نگه دارید.',
  he: 'ספק הבינה המלאכותית שלך עשוי לקבל נתוני פרויקט. אין לשתף את אסימון הגישה.',
  el: 'Ο πάροχος τεχνητής νοημοσύνης μπορεί να λάβει δεδομένα του έργου. Κρατήστε το διακριτικό πρόσβασης απόρρητο.',
  uk: 'Постачальник ШІ може отримати дані проєкту. Нікому не передавайте токен.',
  uz: 'Sunʼiy intellekt provayderingiz loyiha maʼlumotlarini olishi mumkin. Tokenni sir saqlang.',
  mn: 'Таны хиймэл оюуны үйлчилгээ үзүүлэгч төслийн мэдээллийг хүлээн авч магадгүй. Токеныг нууцална уу.',
} satisfies Record<string, string>;

export function desktopMcpPrivacyNotice(locale?: string): string {
  const code = locale?.toLowerCase() ?? 'en';
  if (code === 'zh-hk' || code.startsWith('zh-hant')) return warning['zh-HK'];
  const base = code.split('-')[0];
  return base !== undefined && Object.prototype.hasOwnProperty.call(warning, base)
    ? warning[base as keyof typeof warning]
    : warning.en;
}
