// Arabic (default) and English strings. Values may be functions for plurals.
const ar = {
  appName: 'خطط', close: 'إغلاق', ok: 'موافق', cancel: 'إلغاء', save: 'حفظ', saved: 'تم الحفظ', delete: 'حذف', deleted: 'تم الحذف', add: 'إضافة', back: 'رجوع', send: 'إرسال', apply: 'تطبيق', applied: 'تم التطبيق', failed: 'فشل',
  navTrips: 'رحلاتي', navMap: 'خريطة', navAi: 'المساعد الذكي', navShop: 'مشتريات', navSettings: 'إعدادات',

  // trips
  newTrip: 'رحلة جديدة', noTripsTitle: 'لا توجد رحلات بعد', noTripsText: 'أنشئ أول رحلة لمجموعتك: اختر قالب المدينة أو الغابة وأضف الأماكن.',
  tplCity: 'رحلة مدينة', tplWild: 'رحلة غابة / خلاء', tplCityHint: 'معالم ومطاعم وتنقّل', tplWildHint: 'مسارات ومبيت وتجهيزات',
  tripName: 'اسم الرحلة', tripNamePh: 'مثال: يومان في دمشق القديمة', tripNameWildPh: 'مثال: مشي في غابة الأرز',
  placesToVisit: 'الأماكن المراد زيارتها', placesPh: 'مكان في كل سطر…', placesHint: 'سنحاول تحديد مواقعها على الخريطة تلقائياً عند توفر الإنترنت.',
  budget: 'الميزانية', currency: 'العملة', duration: 'المدة', days: 'يوم', people: 'عدد الأشخاص', transport: 'وسيلة التنقل', walk: 'مشي', car: 'سيارة',
  pace: 'وتيرة الرحلة', paceRelaxed: 'مريحة', paceNormal: 'متوسطة', pacePacked: 'مكثّفة',
  difficulty: 'مستوى الصعوبة', diffEasy: 'سهل', diffMedium: 'متوسط', diffHard: 'صعب', overnight: 'مبيت في الخلاء', addEssentials: 'أضف أغراض الخلاء الأساسية إلى المشتريات',
  createTrip: 'إنشاء الرحلة', tripCreated: 'تم إنشاء الرحلة', errName: 'اكتب اسم الرحلة', errDays: 'عدد الأيام من 1 إلى 14', errPlaceName: 'اكتب اسم المكان',
  nDays: (n) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n <= 10 ? `${n} أيام` : `${n} يوماً`),
  nPlaces: (n) => (n === 0 ? 'بلا أماكن' : n === 1 ? 'مكان واحد' : n === 2 ? 'مكانان' : n <= 10 ? `${n} أماكن` : `${n} مكاناً`),
  dayN: 'اليوم {n}', addDay: 'إضافة يوم', deleteDay: 'حذف اليوم', deleteDayMsg: 'سيُحذف هذا اليوم مع أماكنه ({n}). متابعة؟',
  editTrip: 'تعديل الرحلة', deleteTrip: 'حذف الرحلة', deleteTripMsg: 'سيتم حذف «{name}» نهائياً مع كل أيامها وأماكنها.',
  planned: 'المخطط', places: 'الأماكن', distance: 'المسافة', travelTime: 'زمن التنقل', estimated: '(تقدير)',
  addPlace: 'إضافة مكان', editPlace: 'تعديل المكان', placeName: 'اسم المكان', placeNamePh: 'ابحث أو اكتب الاسم', unnamed: 'بلا اسم',
  location: 'الموقع', noLocation: 'بلا موقع', myLocation: 'موقعي', pickOnMap: 'اختر على الخريطة', clearLocation: 'إزالة الموقع', locationSet: 'تم تحديد الموقع',
  day: 'اليوم', time: 'الوقت', cost: 'التكلفة', note: 'ملاحظة', notePh: 'تفاصيل، حجز، نصيحة…', drag: 'اسحب لإعادة الترتيب',
  noPlacesDay: 'لا أماكن في هذا اليوم بعد.', smartOrder: 'ترتيب ذكي', showOnMap: 'على الخريطة', navigate: 'ملاحة',
  needThree: 'تحتاج 3 أماكن محدّدة الموقع على الأقل للترتيب الذكي', alreadyBest: 'ترتيبك الحالي هو الأقصر تقريباً', optimized: 'تم الترتيب — مسار أقصر بنحو {pct}%',
  locOfflineHint: 'لا يوجد إنترنت الآن: حدّد مواقع الأماكن لاحقاً أو اخترها من الخريطة.', locating: 'جارٍ تحديد مواقع {n} مكان…', locatedN: 'تم تحديد {n} من {total} مكان',
  exportPdf: 'تصدير ومشاركة', exportHint: 'ملف PDF منظّم يحتوي صورة لمسار الرحلة على الخريطة وجدول كل يوم.', generating: 'جارٍ إنشاء الملف…', pdfReady: 'الملف جاهز.', pdfFailed: 'تعذّر إنشاء الملف',
  downloadPdf: 'تنزيل PDF', pdfSaved: 'تم تنزيل الملف', shareFile: 'مشاركة الملف', shareUnsupported: 'المشاركة غير مدعومة في هذا المتصفح', copyText: 'نسخ الخطة كنص', copied: 'تم النسخ', copyFailed: 'تعذّر النسخ',

  // map
  allDays: 'الكل', mapFileMissing: 'ملف الخريطة المحلية غير موجود على الخادم — تُعرض خريطة الإنترنت بدلاً منه.', fitTrip: 'عرض الرحلة كاملة', mapNoTrip: 'افتح رحلة من «رحلاتي» لعرض أماكنها ومسارها هنا.', goToTrips: 'إلى رحلاتي', mapNoLocated: 'لا توجد أماكن محدّدة الموقع في هذه الرحلة بعد.',
  startNav: 'ابدأ الملاحة', endNav: 'إنهاء', remaining: 'المتبقي', eta: 'الوصول خلال', headTo: 'اتجه نحو {name}', straightLine: 'خط مستقيم — الاتجاه نسبة لحركتك', straightLineNorth: 'خط مستقيم — تحرّك ليظهر الاتجاه',
  navStraight: 'لا يتوفر مسار طرق الآن، سنوجّهك بخط مستقيم نحو الوجهة.', rerouting: 'خرجت عن المسار — جارٍ إعادة الحساب', arrivedAt: 'وصلت إلى {name}', nextStop: 'التالي: {name}',
  gpsSearching: 'جارٍ البحث عن إشارة GPS…', gpsDenied: 'لم تُمنح صلاحية الموقع. فعّلها من إعدادات المتصفح.', gpsUnavailable: 'الجهاز لا يدعم تحديد الموقع', gpsWeak: 'إشارة GPS ضعيفة',
  pickHint: 'اضغط على الخريطة لاختيار الموقع',

  // offline maps
  downloadMap: 'الخريطة بلا إنترنت', downloadHint: 'سيُحمَّل ملف خريطة سوريا كاملاً مرة واحدة ويُحفظ على جهازك، فتعمل الخريطة بعدها بلا إنترنت. يُفضَّل استخدام شبكة Wi-Fi.', estSize: 'الحجم',
  startDownload: 'ابدأ التحميل', needInternet: 'يلزم اتصال بالإنترنت للتحميل', downloadFailed: 'فشل التحميل. تأكد من الاتصال وحاول مجدداً.',
  mapSaved: 'تم حفظ خريطة سوريا للعمل بلا إنترنت', offlineUnsupported: 'المتصفح لا يدعم حفظ الخرائط',
  dlRunning: 'جارٍ تحميل الخريطة…', dlKeepOpen: 'أبقِ التطبيق مفتوحاً حتى ينتهي التحميل.', dlReady: 'الخريطة محفوظة على جهازك وتعمل بلا إنترنت.', dlOutdated: 'يتوفر إصدار أحدث من الخريطة.', dlUpdate: 'تحديث الخريطة',

  // assistant
  aiPlaceholder: 'ابحث عن مكان، اقترح أماكن أو رتّب المسار…',
  aiQuickRoute: 'رتّب مسار اليوم', aiQuickRecommend: 'اقترح أماكن قريبة', aiQuickSearch: 'ابحث عن معلم في دمشق',
  aiWelcome: 'مرحباً! أساعدك في **البحث عن أماكن في سوريا**، واقتراح أماكن قريبة، وترتيب محطات اليوم لمسار أقصر. يتطلب البحث والمساعد اتصالاً بالإنترنت (Wi‑Fi أو بيانات الهاتف).',
  engineBuiltin: 'البحث عن الأماكن وترتيب المسارات عبر الإنترنت',
  aiInternetRequired: 'يتطلب المساعد اتصالاً بالإنترنت. اتصل بشبكة Wi‑Fi أو ببيانات الهاتف ثم حاول مجدداً.',
  aiBusy: 'الطلبات كثيرة الآن، حاول بعد دقيقة.',
  aiOutOfScope: 'أستطيع المساعدة فقط في اقتراح الأماكن والبحث عنها في سوريا، أو ترتيب محطات اليوم لمسار أقصر.',
  aiRequestFailed: 'تعذّر إكمال الطلب الآن. تحقق من اتصال الإنترنت وحاول مجدداً.',
  aiNoMatches: 'لم أعثر على أماكن مطابقة داخل سوريا قرب منطقة الخريطة الحالية.',
  aiResultsFound: 'هذه {n} نتيجة داخل سوريا. يمكنك عرض أي مكان على الخريطة أو إضافته مباشرة إلى يومك النشط.',
  aiRecommendDefault: 'معالم سياحية وأماكن مميزة',
  aiSearchDefault: 'معالم في دمشق',
  aiShowOnMap: 'عرض على الخريطة', aiPinOnMap: 'تثبيت على الخريطة', aiAddToDay: 'إضافة لليوم',
  aiAddedToDay: 'تمت إضافة المكان إلى اليوم النشط', aiAddRequiresTrip: 'افتح رحلة وحدد يوماً لإضافة المكان.',
  aiMapFailed: 'تعذّر عرض المكان على الخريطة',
  applyDone: 'تم تطبيق الاقتراح على الرحلة', aiDayGone: 'هذا اليوم لم يعد موجوداً',

  // shopping
  itemPh: 'أضف غرضاً…', doneOf: 'تم {done} من {total}', listEmpty: 'القائمة فارغة', clearDone: 'مسح المنجز', itemExists: 'الغرض موجود في القائمة', suggestions: 'اقتراحات سريعة',
  shopSuggest: 'ماء|خبز|فواكه|مناديل|أكياس نفايات|بطاريات|وجبات خفيفة',
  essentials: 'ماء للشرب|حقيبة إسعافات أولية|مصباح رأس|شاحن متنقل|طعام جاف ومكسّرات|واقي شمس|قبّعة|عيدان ثقاب وولّاعة|أكياس نفايات|بوصلة',

  // settings
  appearance: 'المظهر', themeAuto: 'تلقائي', themeLight: 'نهاري', themeDark: 'ليلي', language: 'لغة التطبيق',
  offlineMaps: 'الخريطة بلا إنترنت', noMapYet: 'لم تحمّل الخريطة بعد.', mapOnDevice: 'خريطة سوريا محفوظة على الجهاز', manageMap: 'إدارة الخريطة', downloadNewRegion: 'تحميل خريطة سوريا', deleteMap: 'حذف الخريطة', deleteMapMsg: 'حذف الخريطة المحمّلة من الجهاز؟ لن تعمل الخريطة بلا إنترنت.',
  installApp: 'تثبيت التطبيق', installIos: 'للتثبيت على آيفون: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».', installed: 'تم تثبيت التطبيق',
  data: 'البيانات', storageUsed: 'المساحة المستخدمة', clearData: 'مسح البيانات المحفوظة', clearDataMsg: 'سيتم حذف كل الرحلات والمشتريات والمحادثة والخرائط المحمّلة من هذا الجهاز نهائياً.',
  nowOffline: 'أنت بلا إنترنت — رحلاتك والخرائط المحمّلة متاحة', nowOnline: 'عاد الاتصال بالإنترنت', updated: 'تم تحديث التطبيق، سيظهر الإصدار الجديد عند إعادة التشغيل', storageFull: 'مساحة التخزين ممتلئة: احذف خرائط أو رحلات قديمة',
};

const en = {
  appName: 'Khattet', close: 'Close', ok: 'OK', cancel: 'Cancel', save: 'Save', saved: 'Saved', delete: 'Delete', deleted: 'Deleted', add: 'Add', back: 'Back', send: 'Send', apply: 'Apply', applied: 'Applied', failed: 'Failed',
  navTrips: 'My trips', navMap: 'Map', navAi: 'Smart assistant', navShop: 'Shopping', navSettings: 'Settings',

  newTrip: 'New trip', noTripsTitle: 'No trips yet', noTripsText: 'Create your group’s first trip: pick the city or forest template and add places.',
  tplCity: 'City trip', tplWild: 'Forest / wild trip', tplCityHint: 'Sights, food, getting around', tplWildHint: 'Trails, camping, gear',
  tripName: 'Trip name', tripNamePh: 'e.g. Two days in the old town', tripNameWildPh: 'e.g. Cedar forest hike',
  placesToVisit: 'Places to visit', placesPh: 'One place per line…', placesHint: 'We’ll try to locate them on the map automatically when online.',
  budget: 'Budget', currency: 'Currency', duration: 'Duration', days: 'days', people: 'People', transport: 'Getting around', walk: 'Walking', car: 'Car',
  pace: 'Trip pace', paceRelaxed: 'Relaxed', paceNormal: 'Normal', pacePacked: 'Packed',
  difficulty: 'Difficulty', diffEasy: 'Easy', diffMedium: 'Medium', diffHard: 'Hard', overnight: 'Overnight camping', addEssentials: 'Add outdoor essentials to the shopping list',
  createTrip: 'Create trip', tripCreated: 'Trip created', errName: 'Enter a trip name', errDays: 'Days must be between 1 and 14', errPlaceName: 'Enter a place name',
  nDays: (n) => (n === 1 ? '1 day' : `${n} days`),
  nPlaces: (n) => (n === 0 ? 'No places' : n === 1 ? '1 place' : `${n} places`),
  dayN: 'Day {n}', addDay: 'Add day', deleteDay: 'Delete day', deleteDayMsg: 'This day and its {n} place(s) will be deleted. Continue?',
  editTrip: 'Edit trip', deleteTrip: 'Delete trip', deleteTripMsg: '“{name}” will be permanently deleted with all its days and places.',
  planned: 'Planned', places: 'Places', distance: 'Distance', travelTime: 'Travel time', estimated: '(estimate)',
  addPlace: 'Add place', editPlace: 'Edit place', placeName: 'Place name', placeNamePh: 'Search or type a name', unnamed: 'Unnamed',
  location: 'Location', noLocation: 'No location', myLocation: 'My location', pickOnMap: 'Pick on map', clearLocation: 'Clear location', locationSet: 'Location set',
  day: 'Day', time: 'Time', cost: 'Cost', note: 'Note', notePh: 'Details, booking, tip…', drag: 'Drag to reorder',
  noPlacesDay: 'No places on this day yet.', smartOrder: 'Smart order', showOnMap: 'On map', navigate: 'Navigate',
  needThree: 'Smart order needs at least 3 located places', alreadyBest: 'Your current order is already near the shortest', optimized: 'Reordered — about {pct}% shorter route',
  locOfflineHint: 'You are offline: set place locations later or pick them on the map.', locating: 'Locating {n} place(s)…', locatedN: 'Located {n} of {total} place(s)',
  exportPdf: 'Export & share', exportHint: 'A tidy PDF with a picture of the trip route on the map and each day’s schedule.', generating: 'Creating the file…', pdfReady: 'File is ready.', pdfFailed: 'Could not create the file',
  downloadPdf: 'Download PDF', pdfSaved: 'File downloaded', shareFile: 'Share file', shareUnsupported: 'Sharing is not supported in this browser', copyText: 'Copy plan as text', copied: 'Copied', copyFailed: 'Could not copy',

  allDays: 'All', mapFileMissing: 'The local map file is missing on the server — showing online tiles instead.', fitTrip: 'Show whole trip', mapNoTrip: 'Open a trip from “My trips” to see its places and route here.', goToTrips: 'Go to My trips', mapNoLocated: 'No located places in this trip yet.',
  startNav: 'Start navigation', endNav: 'End', remaining: 'Remaining', eta: 'Arrive in', headTo: 'Head to {name}', straightLine: 'Straight line — relative to your movement', straightLineNorth: 'Straight line — start moving to see direction',
  navStraight: 'No road route available now; guiding you in a straight line.', rerouting: 'Off route — recalculating', arrivedAt: 'You arrived at {name}', nextStop: 'Next: {name}',
  gpsSearching: 'Looking for a GPS signal…', gpsDenied: 'Location permission denied. Enable it in browser settings.', gpsUnavailable: 'This device cannot get your location', gpsWeak: 'Weak GPS signal',
  pickHint: 'Tap the map to choose the location',

  downloadMap: 'Offline map', downloadHint: 'The whole Syria map file is downloaded once and kept on your device, so the map works without internet afterwards. Wi-Fi is recommended.', estSize: 'Size',
  startDownload: 'Start download', needInternet: 'An internet connection is needed to download', downloadFailed: 'Download failed. Check your connection and retry.',
  mapSaved: 'Syria map saved for offline use', offlineUnsupported: 'This browser cannot store maps',
  dlRunning: 'Downloading the map…', dlKeepOpen: 'Keep the app open until the download finishes.', dlReady: 'The map is saved on your device and works offline.', dlOutdated: 'A newer version of the map is available.', dlUpdate: 'Update map',

  aiPlaceholder: 'Find a place, get suggestions or optimize the route…',
  aiQuickRoute: 'Optimize today’s route', aiQuickRecommend: 'Suggest nearby places', aiQuickSearch: 'Find a landmark in Damascus',
  aiWelcome: 'Hi! I can **find places in Syria**, suggest nearby spots, and reorder a day’s stops for a shorter route. Place search and the assistant require an internet connection.',
  engineBuiltin: 'Place search and route ordering use the internet',
  aiInternetRequired: 'The assistant requires an internet connection. Connect to Wi-Fi or mobile data, then try again.',
  aiBusy: 'Too many requests, try again in a minute.',
  aiOutOfScope: 'I can only help find or recommend places in Syria, or reorder a day’s stops for a shorter route.',
  aiRequestFailed: 'The request could not be completed. Check your internet connection and try again.',
  aiNoMatches: 'No matching places in Syria were found near the current map area.',
  aiResultsFound: 'Here are {n} results in Syria. Show a place on the map or add it directly to your active day.',
  aiRecommendDefault: 'tourist attractions and notable places',
  aiSearchDefault: 'landmarks in Damascus',
  aiShowOnMap: 'Show on map', aiPinOnMap: 'Pin on map', aiAddToDay: 'Add to day',
  aiAddedToDay: 'Place added to the active day', aiAddRequiresTrip: 'Open a trip and select a day before adding a place.',
  aiMapFailed: 'Could not show the place on the map',
  applyDone: 'Suggestion applied to the trip', aiDayGone: 'That day no longer exists',

  itemPh: 'Add an item…', doneOf: '{done} of {total} done', listEmpty: 'The list is empty', clearDone: 'Clear done', itemExists: 'Already on the list', suggestions: 'Quick suggestions',
  shopSuggest: 'Water|Bread|Fruit|Tissues|Trash bags|Batteries|Snacks',
  essentials: 'Drinking water|First-aid kit|Headlamp|Power bank|Dry food & nuts|Sunscreen|Hat|Matches & lighter|Trash bags|Compass',

  appearance: 'Appearance', themeAuto: 'Auto', themeLight: 'Light', themeDark: 'Dark', language: 'App language',
  offlineMaps: 'Offline map', noMapYet: 'The map is not downloaded yet.', mapOnDevice: 'Syria map saved on this device', manageMap: 'Manage map', downloadNewRegion: 'Download Syria map', deleteMap: 'Delete map', deleteMapMsg: 'Delete the downloaded map from this device? The map will no longer work offline.',
  installApp: 'Install app', installIos: 'To install on iPhone: tap Share, then “Add to Home Screen”.', installed: 'App installed',
  data: 'Data', storageUsed: 'Storage used', clearData: 'Clear saved data', clearDataMsg: 'This permanently deletes all trips, shopping items, chat and downloaded maps from this device.',
  nowOffline: 'You are offline — trips and downloaded maps still work', nowOnline: 'Back online', updated: 'App updated; the new version appears on next launch', storageFull: 'Storage is full: delete old maps or trips',
};

const dict = { ar, en };
let lang = 'ar';

export const getLang = () => lang;
export const locale = () => (lang === 'ar' ? 'ar-u-nu-latn' : 'en');

export function setLang(l) {
  lang = dict[l] ? l : 'ar';
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = dict[lang].appName;
}

export function t(key, vars) {
  let v = dict[lang][key] ?? dict.ar[key];
  if (v == null) return key;
  if (typeof v === 'function') return v(vars?.n ?? vars);
  if (vars) v = v.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return v;
}
