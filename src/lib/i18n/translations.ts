export type SupportedLanguage = "en" | "bn" | "hi";

export const LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  en: "English",
  bn: "বাংলা (Bengali)",
  hi: "हिन्दी (Hindi)",
};

export interface TranslationDictionary {
  nav: {
    overview: string;
    assistant: string;
    customers: string;
    dailyOps: string;
    orders: string;
    payments: string;
    invoices: string;
    products: string;
    inventory: string;
    returns: string;
    suppliers: string;
    expenses: string;
    reports: string;
    settings: string;
    logout: string;
  };
  common: {
    loading: string;
    save: string;
    cancel: string;
    confirm: string;
    search: string;
    noData: string;
    errorGeneric: string;
    language: string;
    selectLanguage: string;
  };
  dashboard: {
    todaysSales: string;
    todaysCollections: string;
    totalOutstanding: string;
    pendingDeliveries: string;
    lowStock: string;
    customersWithDues: string;
  };
  assistant: {
    placeholder: string;
    send: string;
    newSession: string;
    confirmAction: string;
    memoryActive: string;
    thinking: string;
  };
  settings: {
    title: string;
    languageTitle: string;
    languageDescription: string;
    savedNotice: string;
  };
}

export const TRANSLATIONS: Record<SupportedLanguage, TranslationDictionary> = {
  en: {
    nav: {
      overview: "Overview",
      assistant: "AI Assistant",
      customers: "Customers",
      dailyOps: "Daily Ops",
      orders: "Orders",
      payments: "Payments",
      invoices: "Invoices",
      products: "Products",
      inventory: "Inventory",
      returns: "Returns",
      suppliers: "Suppliers & Purchases",
      expenses: "Expenses",
      reports: "Reports",
      settings: "Settings",
      logout: "Sign Out",
    },
    common: {
      loading: "Loading...",
      save: "Save",
      cancel: "Cancel",
      confirm: "Confirm",
      search: "Search...",
      noData: "No records found.",
      errorGeneric: "Something went wrong. Please try again.",
      language: "Language",
      selectLanguage: "Preferred Language",
    },
    dashboard: {
      todaysSales: "Today's Sales",
      todaysCollections: "Today's Collections",
      totalOutstanding: "Total Outstanding",
      pendingDeliveries: "Pending Deliveries",
      lowStock: "Low Stock Items",
      customersWithDues: "Customers with Dues",
    },
    assistant: {
      placeholder: "Tell DHANDLY what happened (e.g., 'Give Priya 5 kg rice')...",
      send: "Send",
      newSession: "New Session",
      confirmAction: "Confirm Transaction",
      memoryActive: "Geniffy Memory Active",
      thinking: "Thinking...",
    },
    settings: {
      title: "Shop & User Settings",
      languageTitle: "User Language Preference",
      languageDescription: "Choose your preferred language for the interface and AI assistant.",
      savedNotice: "Language preference saved.",
    },
  },
  bn: {
    nav: {
      overview: "ওভারভিউ",
      assistant: "এআই সহকারী",
      customers: "গ্রাহক",
      dailyOps: "দৈনিক কাজ",
      orders: "অর্ডার",
      payments: "পেমেন্ট",
      invoices: "ইনভয়েস",
      products: "পণ্য",
      inventory: "স্টক",
      returns: "রিটার্ন",
      suppliers: "সরবরাহকারী ও ক্রয়",
      expenses: "খরচ",
      reports: "রিপোর্ট",
      settings: "সেটিংস",
      logout: "লগ আউট",
    },
    common: {
      loading: "লোড হচ্ছে...",
      save: "সংরক্ষণ করুন",
      cancel: "বাতিল",
      confirm: "নিশ্চিত করুন",
      search: "খুঁজুন...",
      noData: "কোনো তথ্য পাওয়া যায়নি।",
      errorGeneric: "একটি সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।",
      language: "ভাষা",
      selectLanguage: "পছন্দের ভাষা",
    },
    dashboard: {
      todaysSales: "আজকের বিক্রি",
      todaysCollections: "আজকের আদায়",
      totalOutstanding: "মোট বাকি",
      pendingDeliveries: "বাকি ডেলিভারি",
      lowStock: "কম স্টক পণ্য",
      customersWithDues: "বাকি থাকা গ্রাহক",
    },
    assistant: {
      placeholder: "কী হয়েছে লিখুন (যেমন: 'প্রিয়াকে ৫ কেজি চাল দাও')...",
      send: "পাঠান",
      newSession: "নতুন সেশন",
      confirmAction: "লেনদেন নিশ্চিত করুন",
      memoryActive: "জেনিফি মেমরি সক্রিয়",
      thinking: "ভাবছি...",
    },
    settings: {
      title: "দোকান ও ব্যবহারকারী সেটিংস",
      languageTitle: "ব্যবহারকারীর ভাষার পছন্দ",
      languageDescription: "ইন্টারফেস এবং এআই সহকারীর জন্য আপনার পছন্দের ভাষা বেছে নিন।",
      savedNotice: "ভাষার পছন্দ সংরক্ষিত হয়েছে।",
    },
  },
  hi: {
    nav: {
      overview: "ओवरव्यू",
      assistant: "एआई सहायक",
      customers: "ग्राहक",
      dailyOps: "दैनिक कार्य",
      orders: "ऑर्डर",
      payments: "भुगतान",
      invoices: "इनवॉइस",
      products: "उत्पाद",
      inventory: "स्टॉक",
      returns: "रिटर्न",
      suppliers: "आपूर्तिकर्ता और खरीद",
      expenses: "खर्च",
      reports: "रिपोर्ट",
      settings: "सेटिंग्स",
      logout: "लॉग आउट",
    },
    common: {
      loading: "लोड हो रहा है...",
      save: "सहेजें",
      cancel: "रद्द करें",
      confirm: "पुष्टि करें",
      search: "खोजें...",
      noData: "कोई रिकॉर्ड नहीं मिला।",
      errorGeneric: "कुछ गलत हो गया। कृपया पुनः प्रयास करें।",
      language: "भाषा",
      selectLanguage: "पसंदीदा भाषा",
    },
    dashboard: {
      todaysSales: "आज की बिक्री",
      todaysCollections: "आज की वसूली",
      totalOutstanding: "कुल बकाया",
      pendingDeliveries: "बाकी डिलीवरी",
      lowStock: "कम स्टॉक उत्पाद",
      customersWithDues: "बकाया वाले ग्राहक",
    },
    assistant: {
      placeholder: "बताएं क्या हुआ (जैसे: 'प्रिया को 5 किलो चावल दो')...",
      send: "भेजें",
      newSession: "नया सत्र",
      confirmAction: "लेन-देन की पुष्टि करें",
      memoryActive: "जेनिफी मेमोरी सक्रिय",
      thinking: "सोच रहा हूँ...",
    },
    settings: {
      title: "दुकान और उपयोगकर्ता सेटिंग्स",
      languageTitle: "उपयोगकर्ता भाषा प्राथमिकता",
      languageDescription: "इंटरफ़ेस और एआई सहायक के लिए अपनी पसंदीदा भाषा चुनें।",
      savedNotice: "भाषा प्राथमिकता सहेजी गई।",
    },
  },
};

export function getTranslation(lang: SupportedLanguage): TranslationDictionary {
  return TRANSLATIONS[lang] || TRANSLATIONS.en;
}
