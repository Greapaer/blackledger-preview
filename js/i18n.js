/* Black Ledger — runtime i18n (ru / en / tr).
   Text is authored in Russian; English and Turkish are applied by translating
   DOM text nodes and a few attributes, so game code does not need to know
   about it. Turkish strings live in js/i18n-tr.js. */
(function () {
  'use strict';
  var STORE = 'rcLang';
  var SUPPORTED = ['ru', 'en', 'tr'];
  var RU_LIKE = ['ru', 'be', 'kk', 'uk', 'uz', 'ky', 'tg', 'tk', 'hy', 'az', 'ka'];
  var lang = 'ru';

  function norm(s) { return String(s).replace(/\s+/g, ' ').trim(); }

  var RAW = {
"Загрузка казино…": "Loading casino…",
"Баланс исчерпан": "Out of funds",
"Посмотрите видео — получите 10 000": "Watch a video — get 10,000",
"1 рука": "1 hand",
"Добавить одну руку": "Add one hand",
"Добавить руку: +1 рука": "Add one hand",
"Добавлена одна рука": "One hand added",
"Боковая ставка за каждую руку, в том числе при выборе 2–3 рук": "Side bet per hand, including when playing 2–3 hands",
"Ultimate · за руку": "Ultimate · per hand",
"Очистить стол": "Clear table",
"игровой валюты": "in-game currency",
"💡 Смотреть рекламу и получить игровую валюту": "💡 Watch an ad and get game currency",
"💰 Получить 1 000 000": "💰 Get 1,000,000",
"Позже": "Later",
"Баланс": "Balance",
"ВЫ ВЫИГРАЛИ": "YOU WIN",
"ВЫ ПРОИГРАЛИ": "YOU LOSE",
"НИЧЬЯ": "PUSH",
"ПРОДОЛЖИТЬ": "CONTINUE",
"Добро пожаловать в мир азарта": "Welcome to the world of chance",
"Выберите игру": "Choose a game",
"Классика казино. Обыграй дилера, не превысив 21. Есть Ultimate Bonus!": "Casino classic. Beat the dealer without going over 21. Ultimate Bonus included!",
"Играть": "Play",
"Ultimate Texas Hold'em против дилера. Ставки на префлопе, флопе, терне. Бонусы!": "Ultimate Texas Hold'em against the dealer. Bet pre-flop, on the flop, turn and river. Bonuses!",
"Европейская рулетка. Ставь на число — получи ×36. История чисел и яркие выигрыши!": "European roulette. Bet on a number — win ×36. Number history and big wins!",
"Новинка": "New",
"Royal Table. Ставь на Игрока, Банкира или Ничью. Статистика и дорожка результатов!": "Royal Table. Bet on Player, Banker or Tie. Statistics and result road!",
"Текущий баланс": "Current balance",
"Бонус за рекламу": "Ad bonus",
"История операций": "Transaction history",
"Нет операций": "No transactions",
"Ultimate Bonus — боковая ставка, которая выплачивается при особых комбинациях карт независимо от основного исхода.": "Ultimate Bonus is a side bet paid on special card combinations regardless of the main outcome.",
"Комбинация": "Combination",
"Выплата": "Payout",
"7♦ 7♦ + 7♦ у дилера": "7♦ 7♦ + dealer's 7♦",
"K♠ K♠ + Blackjack дилера": "K♠ K♠ + dealer Blackjack",
"♠7 ♣7 ♦7 (разные масти)": "♠7 ♣7 ♦7 (different suits)",
"KK одной масти": "KK of the same suit",
"QQ одной масти": "QQ of the same suit",
"JJ одной масти": "JJ of the same suit",
"Другие комбинации": "Other combinations",
"Проигрыш": "Loss",
"Игра": "Game",
"Правила": "Rules",
"Статистика": "Statistics",
"Медленно": "Slow",
"Быстро": "Fast",
"Ставка (": "Bet (",
"Основная": "Main",
"Мин / Макс": "Min / Max",
"Боковая ставка на особые комбинации": "Side bet on special combinations",
"ℹ Таблица выплат": "ℹ Payout table",
"Дилер": "Dealer",
"Игрок": "Player",
"Введите ставку и нажмите «Раздать»": "Enter a bet and press “Deal”",
"Карты в колоде: —": "Cards in deck: —",
"Раздать карты": "Deal cards",
"Правила Блэкджека": "Blackjack rules",
"Цель игры": "Goal",
"Набрать очков больше, чем у дилера, не превысив": "Score more than the dealer without going over",
". Если вы превысите 21 — «перебор» и проигрыш. Дилер берёт карты до тех пор, пока у него не будет не менее 17 очков.": ". If you go over 21 it is a “bust” and you lose. The dealer draws until reaching at least 17.",
"Стоимость карт": "Card values",
"2–10: номинал карты": "2–10: face value",
"J, Q, K: 10 очков": "J, Q, K: 10 points",
"Туз (A): 11 или 1 очко (автоматически)": "Ace (A): 11 or 1 point (automatic)",
"Выплаты": "Payouts",
"Победа": "Win",
"— выплата 1:1": "— pays 1:1",
"Blackjack (21 с 2 карт)": "Blackjack (21 with 2 cards)",
"— выплата 3:2": "— pays 3:2",
"Ничья (Push)": "Push (tie)",
"— возврат ставки": "— bet returned",
"Перебор / Проигрыш": "Bust / Loss",
"— ставка сгорает": "— bet is lost",
"Действия": "Actions",
"Взять": "Hit",
"— взять ещё одну карту": "— take one more card",
"Стоп": "Stand",
"— остановиться, дилер вскрывает карты": "— stop, the dealer reveals cards",
"Удвоить": "Double",
"— удвоить ставку и взять ровно одну карту": "— double the bet and take exactly one card",
"Сплит": "Split",
"— разделить пару на две руки": "— split a pair into two hands",
"Сплит (Split)": "Split",
"Если первые две карты одного ранга — можно разделить их на две отдельные руки. Максимум 4 руки. После сплита каждая рука начинается с одной карты и играется как обычно; тузы повторно делить нельзя. Для остальных пар при выпадении ещё одной такой же карты можно сделать сплит снова.": "If your first two cards have the same rank you can split them into two separate hands, up to 4 hands. After a split each hand starts with one card and is played normally; Aces cannot be re-split. For other pairs, another matching card lets you split again.",
"Удвоение": "Double down",
"После первых двух карт можно удвоить ставку — вы получите ровно одну дополнительную карту и игра продолжится.": "After the first two cards you can double your bet — you get exactly one more card and the hand continues.",
"Боковая ставка на особые комбинации карт. Нажмите «Таблица выплат» в игровом экране, чтобы увидеть все возможные комбинации. Выплачивается независимо от основного исхода.": "A side bet on special card combinations. Press “Payout table” on the game screen to see all combinations. Paid regardless of the main outcome.",
"Игр сыграно": "Games played",
"Побед": "Wins",
"Поражений": "Losses",
"Ничьих": "Draws",
"Чистый P&L": "Net P&L",
"Процент побед": "Win rate",
"Сплитов": "Splits",
"Общий выигрыш": "Total won",
"Общий проигрыш": "Total lost",
"История раундов": "Round history",
"История пуста. Сыграйте первый раунд!": "No history yet. Play your first round!",
"Ставка": "Bet",
"Исход": "Outcome",
"Итог": "Result",
"Другие игры": "Other games",
"Раздать": "Deal",
"Стол": "Table",
"Ваши карты": "Your cards",
"Сделайте ставку и нажмите «Раздать»": "Place a bet and press “Deal”",
"Сет": "Three of a kind",
"Стрит": "Straight",
"Флеш": "Flush",
"Фулл-хаус": "Full house",
"Каре": "Four of a kind",
"Стрит-флеш": "Straight flush",
"Роял-флеш": "Royal flush",
"Фолдов": "Folds",
"Макс. выигрыш": "Max win",
"Лучшая комбо": "Best combo",
"Всего выиграно": "Total won",
"Всего проиграно": "Total lost",
"Рука игрока": "Player's hand",
"Рука дилера": "Dealer's hand",
"Основные ставки": "Main bets",
"BB/Ante — обязательная ставка, ставится дважды (BB и Ante одновременно).": "BB/Ante — mandatory bet, placed twice (BB and Ante together).",
"— боковая ставка на получение комбинации от Сета и выше.": "— side bet on making three of a kind or better.",
"— боковая ставка на стартовые карты (AA, AK suited и т.д.).": "— side bet on the starting cards (AA, AK suited, etc.).",
"Ставка Play": "Play bet",
"Префлоп:": "Pre-flop:",
"Ставка 4× (рекомендуется с сильными картами) или чек.": "Bet 4× (recommended with strong cards) or check.",
"Флоп:": "Flop:",
"Ставка 2× или чек.": "Bet 2× or check.",
"Терн/Ривер:": "Turn/River:",
"Ставка 1× или фолд (теряете Ante и BB).": "Bet 1× or fold (you lose Ante and BB).",
"Комбинации рук": "Hand rankings",
"A K Q J 10 одной масти": "A K Q J 10 of the same suit",
"5 подряд одной масти": "5 in a row of the same suit",
"4 одинаковых": "4 of a kind",
"Тройка + пара": "Three + a pair",
"5 одной масти": "5 of the same suit",
"5 карт подряд": "5 cards in a row",
"3 одинаковых": "3 of a kind",
"Две пары": "Two pair",
"2 пары": "2 pairs",
"Пара": "Pair",
"2 одинаковых": "2 of a kind",
"Крутите колесо...": "Spin the wheel...",
"Выбранная фишка": "Selected chip",
"Всего поставлено": "Total staked",
"Выберите фишку": "Choose a chip",
"Быстрый": "Fast",
"Медленный": "Slow",
"Сброс": "Clear",
"Повторить": "Rebet",
"Крутить": "Spin",
"Выберите ставку и крутите колесо": "Place a bet and spin the wheel",
"Последние результаты": "Recent results",
"Спинов": "Spins",
"Горячее число": "Hot number",
"Распределение цветов": "Color distribution",
"красных": "red",
"чёрных": "black",
"зелёных": "green",
"История спинов": "Spin history",
"История пуста. Сыграйте первый спин!": "No history yet. Play your first spin!",
"Число": "Number",
"Тип": "Type",
"Правила рулетки": "Roulette rules",
"Европейская рулетка имеет 37 секторов (0–36). Шарик останавливается случайно. Вы делаете ставку на результат. Выбирайте один или несколько типов ставок одновременно.": "European roulette has 37 pockets (0–36). The ball stops at random. You bet on the outcome. Choose one or several bet types at once.",
"Внешние ставки (×2)": "Outside bets (×2)",
"Красное / Чёрное": "Red / Black",
"Чётное / Нечётное": "Even / Odd",
"Дюжины / Колонны (×3)": "Dozens / Columns (×3)",
"Колонны 1/2/3": "Columns 1/2/3",
"Прямая ставка": "Straight-up bet",
"На одно число": "On a single number",
"Ноль (0)": "Zero (0)",
"Самый высокий риск, самая высокая выплата. При победе вы получаете ставку × 36.": "Highest risk, highest payout. If you win you receive your bet × 36.",
"Красные числа": "Red numbers",
"Бонусные ставки": "Bonus bets",
"Бонусные ставки — дополнительные боковые ставки, независимые от основного исхода.": "Bonus bets are extra side bets, independent of the main outcome.",
"Рука": "Hand",
"Игрок 3 карты = 8": "Player 3 cards = 8",
"Условие": "Condition",
"Натурал победитель": "Winning natural",
"Победа с перевесом 9": "Win by 9",
"Победа с перевесом 8": "Win by 8",
"Победа с перевесом 7": "Win by 7",
"Победа с перевесом 6": "Win by 6",
"Победа с перевесом 5": "Win by 5",
"Победа с перевесом 4": "Win by 4",
"Любая пара в первых 2 картах": "Any pair in the first 2 cards",
"Идеальная пара (одна масть)": "Perfect pair (same suit)",
"Пара разных мастей": "Pair of different suits",
"Ваша ставка (": "Your bet (",
"Ничья": "Tie",
"Банкир": "Banker",
"✦ Бонусные ставки ✦": "✦ Bonus bets ✦",
"🐉 Dragon — Игрок": "🐉 Dragon — Player",
"Победа с отрывом": "Win by a margin",
"🐉 Dragon — Банкир": "🐉 Dragon — Banker",
"Любая пара × 5": "Any pair × 5",
"Идеальная пара × 25": "Perfect pair × 25",
"ℹ Как работают бонусные ставки?": "ℹ How do bonus bets work?",
"Выберите ставку и нажмите «Раздать»": "Choose a bet and press “Deal”",
"Дорожка результатов": "Result road",
"Правила Баккара": "Baccarat rules",
"Баккара — карточная игра, где вы делаете ставку на то, чья рука окажется ближе к": "Baccarat is a card game where you bet on whose hand will end up closest to",
"очкам: рука Игрока, рука Банкира или Ничья.": "points: the Player hand, the Banker hand or a Tie.",
"Карта": "Card",
"Очки": "Points",
"Номинал": "Face value",
"0 очков": "0 points",
"Туз (A)": "Ace (A)",
"1 очко": "1 point",
"Если сумма ≥ 10, от неё отнимают 10. Например: 7+8=15 → 5 очков.": "If the total is 10 or more, 10 is subtracted. Example: 7+8=15 → 5 points.",
"Ставки и выплаты": "Bets and payouts",
"— выплата 0.95:1 (5% комиссия)": "— pays 0.95:1 (5% commission)",
"— выплата 8:1": "— pays 8:1",
"Натурал (Natural)": "Natural",
"Если после первых двух карт сумма Игрока или Банкира равна": "If after the first two cards the Player or Banker total is",
"8 или 9": "8 or 9",
"— натурал. Раунд завершается немедленно.": "— a natural. The round ends immediately.",
"Добор — Игрок": "Draw — Player",
"Сумма": "Total",
": берёт третью карту": ": draws a third card",
": стоит": ": stands",
": натурал": ": natural",
"Добор — Банкир": "Draw — Banker",
": берёт всегда": ": always draws",
": берёт, если карта Игрока ≠ 8": ": draws if the Player's card is not 8",
": берёт, если карта Игрока 2–7": ": draws if the Player's card is 2–7",
": берёт, если карта Игрока 4–7": ": draws if the Player's card is 4–7",
": берёт, если карта Игрока 6–7": ": draws if the Player's card is 6–7",
"ДОРОЖКА РЕЗУЛЬТАТОВ": "RESULT ROAD",
"Ставка на": "Bet on",
"Счёт": "Score",
"Главное меню": "Main menu",
"✦ Игрок ✦": "✦ Player ✦",
"Про": "Pro",
"филь": "file",
"Ваши деньги, партии и место в рейтинге": "Your money, games and leaderboard rank",
"Гость — вход в Яндекс ID сохранит прогресс": "Guest — signing in with Yandex ID saves your progress",
"Войти с Яндекс ID": "Sign in with Yandex ID",
"ТОП": "TOP",
"История": "History",
"Итоги по всем играм": "Totals across all games",
"Партий сыграно": "Games played",
"Выиграно": "Won",
"Проиграно": "Lost",
"Лучший выигрыш": "Best win",
"Винрейт": "Win rate",
"По играм": "By game",
"Прогресс сохраняется в облаке Яндекса": "Progress is saved in the Yandex cloud",
"Рейтинг игроков": "Leaderboard",
"По балансу": "By balance",
"По выигрышу": "By winnings",
"Загрузка…": "Loading…",
"Обновить рейтинг": "Refresh leaderboard",
"Все": "All",
"Операций:": "Operations:",
"Приход": "Income",
"Расход": "Expense",
"Операций пока нет": "No operations yet",
"Профиль": "Profile",
"Звуковые эффекты": "Sound effects",
"Музыка": "Music",
"Язык": "Language",
"Реклама не запустилась, попробуйте позже": "The ad did not start, please try again later",
"Бонус (тест)": "Bonus (test)",
"Бонус (офлайн)": "Bonus (offline)",
"Реклама недоступна, попробуйте позже": "Ads are unavailable, please try again later",
"Бонус не начислен — нужно досмотреть ролик": "Bonus not granted — you need to watch the whole video",
"Вход доступен в Яндекс Играх": "Sign-in is available in Yandex Games",
"Вы вошли в Яндекс ID": "You are signed in with Yandex ID",
"Авторизация отменена": "Sign-in cancelled",
"Отмена": "Cancel",
"Продолжить": "Continue",
"Возврат ставки (прерванный раунд)": "Stake refund (interrupted round)",
"— Бонус за рекламу": "— Ad bonus",
"— Бонус (тест)": "— Bonus (test)",
"— Бонус (офлайн)": "— Bonus (offline)",
"Введите сумму ставки": "Enter a bet amount",
"Недостаточно средств": "Not enough funds",
"Выберите зону ставки": "Choose a betting area",
"Введите ставку и выберите зону": "Enter a bet and choose an area",
"Сделайте ставку": "Place a bet",
"Ставки: основная ставка и боковая Ultimate": "Bets: main bet and Ultimate side bet",
"Ставки: введите сумму, затем выберите зону": "Bets: enter an amount, then pick a zone",
"Выберите, на кого ставите": "Choose who you bet on",
"Ставки: BB / Ante, Trips и Ultimate": "Bets: BB / Ante, Trips and Ultimate",
"Стол ставок: число, поле или промежуток между числами (2 и 4)": "Betting table: number, field or the gap between numbers (2 or 4)",
"Загрузка Black Ledger…": "Loading Black Ledger…",
"Бонус": "Bonus",
"Баккара — бонусные ставки": "Baccarat — bonus bets",
"Баккара — бонусные выплаты": "Baccarat — bonus payouts",
"Раздача...": "Dealing...",
"Ваш ход": "Your turn",
"🐉 Dragon Игрок: +": "🐉 Dragon Player: +",
"🐉 Dragon Игрок: возврат": "🐉 Dragon Player: push",
"🐉 Dragon Банкир: +": "🐉 Dragon Banker: +",
"🐉 Dragon Банкир: возврат": "🐉 Dragon Banker: push",
"победа Игрока": "Player wins",
"победа Банкира": "Banker wins",
"ничья": "tie",
"Победа Игрока!": "Player wins!",
"Победа Банкира!": "Banker wins!",
"Ничья!": "Tie!",
"Сбросить всю статистику?": "Reset all statistics?",
"Статистика сброшена": "Statistics reset",
"Перебор": "Bust",
"Перебор!": "Bust!",
"Минимальная ставка: 10": "Minimum bet: 10",
"Максимальная ставка: 50 000": "Maximum bet: 50,000",
"Блэкджек — Ultimate Bonus ставка": "Blackjack — Ultimate Bonus bet",
"Блэкджек — ставка": "Blackjack — bet",
"Блэкджек — сплит доп. ставка": "Blackjack — split extra bet",
"Блэкджек — Ultimate Bonus выплата": "Blackjack — Ultimate Bonus payout",
"Блэкджек — Ultimate Bonus выплата (сплит)": "Blackjack — Ultimate Bonus payout (split)",
"Блэкджек — BLACKJACK!": "Blackjack — BLACKJACK!",
"Блэкджек — победа": "Blackjack — win",
"Блэкджек — ничья": "Blackjack — push",
"Блэкджек": "Blackjack",
"Недостаточно средств для удвоения": "Not enough funds to double",
"Победа!": "Win!",
"Сплит завершён": "Split finished",
"Ничья — возврат": "Push — bet returned",
"Играть снова": "Play again",
"Blackjack! 3:2": "Blackjack! 3:2",
"Старшая карта": "High card",
"BB / Ante минимум 1": "BB / Ante minimum is 1",
"Покер — ставка (Ante+BB)": "Poker — bet (Ante+BB)",
"Покер — Trips": "Poker — Trips",
"Покер — Ultimate": "Poker — Ultimate",
"Покер — выплата": "Poker — payout",
"Покер": "Poker",
"Префлоп — выберите действие": "Pre-flop — choose an action",
"Префлоп": "Pre-flop",
"Ставка 4×": "Bet 4×",
"Чек": "Check",
"Флоп": "Flop",
"Ставка 2×": "Bet 2×",
"Терн / Ривер": "Turn / River",
"Ставка 1×": "Bet 1×",
"Фолд": "Fold",
"Вы сбросили карты": "You folded",
"Новая игра": "New game",
"Сбросить всю статистику покера?": "Reset all poker statistics?",
"Недостаточно средств для повтора": "Not enough funds to rebet",
"Колесо крутится...": "The wheel is spinning...",
"Рулетка — ставка": "Roulette — bet",
"Рулетка": "Roulette",
"Красное": "Red",
"Чёрное": "Black",
"Чётное": "Even",
"Нечётное": "Odd",
"Колонна 1": "Column 1",
"Колонна 2": "Column 2",
"Колонна 3": "Column 3",
"Сбросить всю статистику рулетки?": "Reset all roulette statistics?",
"Баккара": "Baccarat",
"Авторизован • прогресс сохраняется в облаке": "Signed in • progress is saved to the cloud",
"Гость • войдите, чтобы прогресс сохранялся": "Guest • sign in to save your progress",
"Рейтинг доступен в Яндекс Играх": "The leaderboard is available in Yandex Games",
"Блэкджеков": "Blackjacks",
"Партий": "Games",
"Операций пока нет — сыграйте партию": "No operations yet — play a game",
"Ваш результат:": "Your result:",
"• войдите в Яндекс ID, чтобы попасть в рейтинг": "• sign in with Yandex ID to enter the leaderboard",
"Рейтинг пока пуст — сыграйте партию!": "The leaderboard is empty — play a game!",
"(вы)": "(you)",
"Рейтинг недоступен. Создайте лидерборд": "Leaderboard unavailable. Create a leaderboard",
"в консоли разработчика.": "in the developer console.",
"Сбросить всю статистику и историю операций? Это нельзя отменить.": "Reset all statistics and transaction history? This cannot be undone.",
"Бонусы": "Bonuses",
"Прочее": "Other",
"У дилера блэкджек": "Dealer has blackjack",
"Раунд прервался после раздачи — ставка не возвращается": "The round was interrupted after the deal — the stake is not refunded",
"и бонусы": " and bonuses",
"Регулярные награды, реклама и кликер": "Recurring rewards, ads and the clicker",
"Регулярные бонусы": "Recurring bonuses",
"Каждые 10 минут": "Every 10 minutes",
"Каждые 30 минут": "Every 30 minutes",
"Начисляется автоматически": "Credited automatically",
"Ещё бонусы": "More bonuses",
"Посмотрите ролик — и сумма ваша": "Watch a video — the money is yours",
"Кликер": "Clicker",
"Каждый клик +10": "Every click +10",
"Кликов:": "Clicks:",
"Заработано:": "Earned:",
"🎁 Открыть бонусы": "🎁 Open bonuses",
"Бонус: каждые 10 минут": "Bonus: every 10 minutes",
"Бонус: каждые 30 минут": "Bonus: every 30 minutes",
"— Бонус: каждые 10 минут": "— Bonus: every 10 minutes",
"— Бонус: каждые 30 минут": "— Bonus: every 30 minutes",
"✦ Бонусы ✦": "✦ Bonuses ✦",
"Звук включён": "Sound on",
"Звук выключен": "Sound off",
"Пораж.": "Loss",
"войдите в Яндекс ID, чтобы попасть в рейтинг": "sign in with Yandex ID to enter the leaderboard",
"✦ Все": "✦ All",
"Блэкджек — удвоение": "Blackjack — double down",
"Классический видеопокер Jacks or Better. Держите карты, меняйте остальные и играйте до 21 руки сразу!": "Classic Jacks or Better video poker. Hold your cards, draw replacements and play up to 21 hands at once!",
"Количество рук": "Number of hands",
"Ставка на руку": "Bet per hand",
"Быстрая ставка": "Quick bet",
"Макс": "Max",
"Рук": "Hands",
"На руку": "Per hand",
"Всего": "Total",
"Ваша раздача": "Your deal",
"Нажмите на карты, чтобы удержать": "Click cards to hold",
"Комбинация удержана автоматически": "Combination held automatically",
"Комбинация удержана автоматически. Нажмите на карты, чтобы изменить": "Combination held automatically. Click cards to change",
"Готовые комбинации удерживаются автоматически. Нажмите на карту, чтобы изменить удержание.": "Made combinations are held automatically. Click a card to change its hold.",
"Ваши руки": "Your hands",
"Нажмите на карту в любой руке, чтобы удержать": "Click a card in any hand to hold it",
"Комбинация удержана автоматически. Нажмите на карту в любой руке, чтобы изменить": "Combination held automatically. Click a card to change it",
"Сделайте ставку и нажмите «Раздать»": "Place your bet and press “Deal”",
"Удержать всё": "Hold all",
"Сбросить": "Clear",
"Замена": "Draw",
"Новая раздача": "New deal",
"Результаты": "Results",
"Без выигрыша": "No win",
"Лучшая рука": "Best hand",
"Выберите карты для удержания и нажмите «Замена»": "Choose cards to hold and press “Draw”",
"Пара J+": "Jacks or Better",
"Пара валетов, дам, королей или тузов": "Pair of Jacks, Queens, Kings or Aces",
"Выплаты указаны за ставку на руку в режиме максимальной ставки (5 кредитов).": "Payouts are shown for the per-hand bet at the maximum 5-credit wager.",
"Рук сыграно": "Hands played",
"История раздач": "Deal history",
"История пуста. Сыграйте первую раздачу!": "No history yet. Play your first deal!",
"Сбросить статистику": "Reset statistics",
"Сбросить всю статистику видеопокера?": "Reset all video poker statistics?",
"Видеопокер — ставка": "Video Poker — bet",
"Видеопокер — выплата": "Video Poker — payout",
"Соберите лучшую комбинацию из пяти карт. В игре используется классическая таблица Jacks or Better: минимальная оплачиваемая комбинация — пара валетов, дам, королей или тузов.": "Build the best five-card poker hand. The game uses the classic Jacks or Better pay table: the lowest paying hand is a pair of Jacks, Queens, Kings or Aces.",
"Как играть": "How to play",
"Выберите количество рук (1, 3, 5, 10, 19 или 21) и ставку на руку. Нажмите «Раздать» — вы получите пять общих карт. Нажмите на карты, которые хотите оставить, затем нажмите «Замена». Карты без удержания заменяются новыми; каждая рука получает собственную замену.": "Choose the number of hands (1, 3, 5, 10, 19 or 21) and the bet per hand. Press “Deal” to receive five shared cards. Click the cards you want to keep, then press “Draw”. Cards you do not hold are replaced; every hand gets its own draw.",
"Мульти-руки": "Multi-hand",
"При игре на несколько рук первые пять карт общие. Удержания применяются ко всем рукам, а замена для каждой руки раздаётся из отдельной колоды. Каждая рука оплачивается отдельно.": "When playing several hands, the first five cards are shared. Holds apply to every hand, and each hand draws replacements from its own deck. Every hand pays separately.",
"Ставка на руку — это максимальная ставка из 5 кредитов. Таблица выплат показывает множитель к ставке на руку. Например, ставка 100 на 21 руку = 2 100, а роял-флеш на одной руке принесёт 80 000.": "The bet per hand is the maximum 5-credit wager. The pay table shows the multiplier applied to the bet per hand. For example, a bet of 100 on 21 hands costs 2,100, and a royal flush on one hand pays 80,000.",
"Таблица выплат": "Pay table",
"Комбинации": "Hand rankings",
"Важно": "Important",
"Пара ниже валетов не оплачивается. Туз может быть младшей картой в стрите A-2-3-4-5. Если ни одна рука не собрала оплачиваемую комбинацию, ставка проигрывает.": "A pair below Jacks does not pay. An Ace can play low in the A-2-3-4-5 straight. If no hand makes a paying combination, the bet loses.",
"Сохранить схему": "Save layout",
"Загрузить схему": "Load layout",
"Схема ставки не сохранена": "No saved bet layout",
"Схема сохранена": "Layout saved",
"Схема загружена": "Layout loaded",
"Схема не сохранена": "No saved layout",
"Сначала сделайте ставку": "Place a bet first",
"Недостаточно средств для схемы": "Not enough chips for this layout",
"Сохранено: ": "Saved: ",
"Конфигурации": "Configurations",
"Сохранённые": "Saved",
"Числа": "Numbers",
"Числа в конфигурации": "Numbers in the configuration",
"Наведите на конфигурацию": "Hover over a configuration",
"Сохранённые конфигурации": "Saved configurations",
"Сохранить текущую ставку": "Save current bet",
"До 3 конфигураций. Наведите или нажмите на карточку, чтобы увидеть числа.": "Up to 3 configurations. Hover or tap a card to see the numbers.",
"Стол ставок": "Betting table",
"Наведите на число": "Hover over a number",
"Фишка": "Chip",
"Выберите фишку, наведите на число — фишка встанет на число и соседние клетки. Нажмите, чтобы добавить ставку.": "Choose a chip and hover over a number — the chip is placed on the number and its neighbouring cells. Click to add the bet.",
"Загрузить": "Load",
"Удалить": "Delete",
"Пока нет сохранённых конфигураций.": "No saved configurations yet.",
"Сделайте ставку и нажмите «Сохранить текущую ставку».": "Place a bet and press “Save current bet”.",
"Нет конфигураций": "No configurations",
"Максимум 3 конфигурации": "Maximum 3 configurations",
"Максимум 3 конфигурации. Удалите одну.": "Maximum 3 configurations. Delete one.",
"Конфигурация сохранена": "Configuration saved",
"Конфигурация загружена": "Configuration loaded",
"Конфигурация удалена": "Configuration deleted",
"Конфигурация не найдена": "Configuration not found",
"Конфигурация пуста": "Configuration is empty",
"Недостаточно средств для конфигурации": "Not enough funds for this configuration",
"Нечего отменять": "Nothing to undo",
"Ставка отменена: ": "Bet undone: ",
"Недостаточно средств: нужно ": "Not enough funds: need ",
"Максимальная ставка на число: ": "Maximum bet per number: ",
"Конфигурации: 0 / 3": "Configurations: 0 / 3",
// BUGFIX #3: poker labels that previously stayed Russian in other languages.
"Ставки": "Bets",
"Анте / ББ": "Ante / BB",
"Трипс": "Trips",
"Ультимейт": "Ultimate",
// BUGFIX #3: pay-table titles + hand rows that were hardcoded English in the Russian UI.
"Трипс-бонус": "Trips Bonus",
"Ультимейт-бонус": "Ultimate Bonus",
"AK одной масти": "AK suited",
"AQ одной масти": "AQ suited",
"AJ одной масти": "AJ suited",
"AK разных мастей": "AK offsuit",
"AQ разных мастей": "AQ offsuit",
"AJ разных мастей": "AJ offsuit",
};
  var EN = {};
  Object.keys(RAW).forEach(function (k) { EN[norm(k)] = RAW[k]; });

  var P = [
    [/^Победы (\d+)%$/, function (m) { return 'Wins ' + m[1] + '%'; }],
    [/^Ничьи (\d+)%$/, function (m) { return 'Draws ' + m[1] + '%'; }],
    [/^Поражения (\d+)%$/, function (m) { return 'Losses ' + m[1] + '%'; }],
    [/^Игрок (\d+)%$/, function (m) { return 'Player ' + m[1] + '%'; }],
    [/^Банкир (\d+)%$/, function (m) { return 'Banker ' + m[1] + '%'; }],
    [/^Ничья (\d+)%$/, function (m) { return 'Tie ' + m[1] + '%'; }],
    [/^винрейт (\d+)%$/, function (m) { return 'win rate ' + m[1] + '%'; }],
    [/^Колода перемешана \((\d+) колоды\)$/, function (m) { return 'Deck shuffled (' + m[1] + ' decks)'; }],
    [/^Карты в колоде: (.*)$/, function (m) { return 'Cards in deck: ' + m[1]; }],
    [/^Играет Рука (\d+)$/, function (m) { return 'Hand ' + m[1] + ' to play'; }],
    [/^Рука (\d+)$/, function (m) { return 'Hand ' + m[1]; }],
    [/^Минимальная ставка: (.*)$/, function (m) { return 'Minimum bet: ' + m[1]; }],
    [/^Максимальная ставка: (.*)$/, function (m) { return 'Maximum bet: ' + m[1]; }],
    [/^Блэкджек — сплит рука (\d+) победа$/, function (m) { return 'Blackjack — split hand ' + m[1] + ' win'; }],
    [/^Блэкджек — сплит рука (\d+) ничья$/, function (m) { return 'Blackjack — split hand ' + m[1] + ' push'; }],
    [/^Баккара — ставка на (.*)$/, function (m, L) { return 'Baccarat — bet on ' + L(m[1]); }],
    [/^Баккара — (победа Игрока|победа Банкира|ничья)$/, function (m, L) { return 'Baccarat — ' + L(m[1]); }],
    [/^(\S+) Выпало (\d+) ?· ?(.*)$/, function (m) { return m[1] + ' Rolled ' + m[2] + ' · ' + m[3]; }],
    [/^Рулетка — выплата \((\d+)\)$/, function (m) { return 'Roulette — payout (' + m[1] + ')'; }],
    [/^Конфигурация (\d+) · (\d+) (?:число|числа|чисел) · (.*)$/, function (m) { return 'Configuration ' + m[1] + ' · ' + m[2] + (m[2] === '1' ? ' number · ' : ' numbers · ') + m[3]; }],
    [/^Конфигурация (\d+) · (.*)$/, function (m, L) { return 'Configuration ' + m[1] + ' · ' + L(m[2]); }],
    [/^Конфигурация (\d+)$/, function (m) { return 'Configuration ' + m[1]; }],
    [/^(\d+) (?:число|числа|чисел) · (.*)$/, function (m, L) { return m[1] + (m[1] === '1' ? ' number · ' : ' numbers · ') + L(m[2]); }],
    [/^(\d+) (?:число|числа|чисел)$/, function (m) { return m[1] + (m[1] === '1' ? ' number' : ' numbers'); }],
    [/^Конфигурации: (\d+) \/ 3 · последняя: (\d+) (?:число|числа|чисел)$/, function (m) { return 'Configurations: ' + m[1] + ' / 3 · latest: ' + m[2] + (m[2] === '1' ? ' number' : ' numbers'); }],
    [/^Удалить конфигурацию (\d+)\?$/, function (m) { return 'Delete configuration ' + m[1] + '?'; }],
    [/^(.+) × (\d+) (?:число|числа|чисел)$/, function (m, L) { return L(m[1]) + ' × ' + m[2] + (m[2] === '1' ? ' number' : ' numbers'); }],
    [/^Покер — Play bet (\d+)×$/, function (m) { return 'Poker — Play bet ' + m[1] + '×'; }],
    [/^№(\d+)$/, function (m) { return '#' + m[1]; }],
    [/^(\d+(?:\.\d+)?)К$/, function (m) { return m[1] + 'K'; }],
    [/^(Блэкджеков|Сплитов|Фолдов|Ничьих|Лучшая комбо): (.*)$/, function (m, L) { return L(m[1]) + ': ' + L(m[2]); }],
    [/^Ставка прерванного раунда возвращена: (.*)$/, function (m) { return 'Stake of the interrupted round refunded: ' + m[1]; }],
    [/^Ставка: (.*)$/, function (m) { return 'Bet: ' + m[1]; }],
    [/^Ничья ?· ?(.*)$/, function (m) { return 'Tie · ' + m[1]; }],
    [/^🐉 Dragon (Игрок|Банкир): \+(.*)$/, function (m, L) { return '🐉 Dragon ' + L(m[1]) + ': +' + m[2]; }],
    [/^Побед: (\d+) из (\d+)$/, function (m) { return 'Wins: ' + m[1] + ' of ' + m[2]; }],
    [/^Лучшая рука: (.*)$/, function (m, L) { return 'Best hand: ' + L(m[1]); }]
  ];

  // Turkish dictionary + patterns (js/i18n-tr.js, loaded before this file).
  var TRX = window.RC_I18N_TR || { raw: {}, patterns: [] };
  var TR = {};
  Object.keys(TRX.raw).forEach(function (k) { TR[norm(k)] = TRX.raw[k]; });
  var DICT = { en: EN, tr: TR };
  var PATS = { en: P, tr: TRX.patterns || [] };

  function lookup(core) {
    if (!core) return null;
    var D = DICT[lang], PP = PATS[lang];
    if (!D) return null;
    if (Object.prototype.hasOwnProperty.call(D, core)) return D[core];
    for (var i = 0; i < PP.length; i++) {
      var m = PP[i][0].exec(core);
      if (m) return PP[i][1](m, function (x) { var r = lookup(norm(x)); return r === null ? x : r; });
    }
    var parts = core.split(/(\s*[·|,]\s*)/);
    if (parts.length > 1) {
      var changed = false;
      var out = parts.map(function (p, idx) {
        if (idx % 2) return p;
        var r = lookup(norm(p));
        if (r !== null) { changed = true; return r; }
        return p;
      });
      if (changed) return out.join('');
    }
    return null;
  }

  function toEn(src) {
    var core = norm(src);
    if (!core || !/[А-Яа-яЁё№]/.test(core)) return src;
    var r = lookup(core);
    if (r === null) return src;
    var lead = (/^\s*/.exec(src) || [''])[0];
    var trail = (/\s*$/.exec(src) || [''])[0];
    return lead + r + trail;
  }

  // ------------------------------------------------------------ DOM walking
  var store = typeof WeakMap === 'function' ? new WeakMap() : null;
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1 };

  function applyText(n) {
    var p = n.parentNode;
    if (p && SKIP[p.nodeName]) return;
    var rec = store.get(n);
    var cur = n.data;
    var src = rec && cur === rec.out ? rec.src : cur;
    var out = lang === 'ru' ? src : toEn(src);
    if (rec || out !== src) store.set(n, { src: src, out: out });
    if (out !== cur) n.data = out;
  }

  var ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  function applyAttrs(el) {
    if (!el.getAttribute) return;
    var rec = el.__i18n || (el.__i18n = {});
    ATTRS.forEach(function (a) {
      var cur = el.getAttribute(a);
      if (cur === null) return;
      var r = rec[a];
      var src = r && cur === r.out ? r.src : cur;
      var out = lang === 'ru' ? src : toEn(src);
      if (r || out !== src) rec[a] = { src: src, out: out };
      if (out !== cur) el.setAttribute(a, out);
    });
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { applyText(root); return; }
    if (root.nodeType !== 1) return;
    applyAttrs(root);
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null);
    var n;
    while ((n = tw.nextNode())) {
      if (n.nodeType === 3) applyText(n); else applyAttrs(n);
    }
  }

  var observer = null;
  function observe() {
    if (observer || !window.MutationObserver) return;
    observer = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (r.type === 'characterData') applyText(r.target);
        else if (r.type === 'attributes') applyAttrs(r.target);
        else for (var j = 0; j < r.addedNodes.length; j++) walk(r.addedNodes[j]);
      }
    });
    observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ATTRS
    });
  }

  // ---------------------------------------------------------------- public
  function paintSwitch() {
    var btns = document.querySelectorAll('[data-lang]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-lang') === lang);
    }
  }

  function apply() {
    document.documentElement.lang = lang;
    walk(document.documentElement);
    paintSwitch();
  }

  function set(l, remember) {
    if (SUPPORTED.indexOf(l) === -1) l = 'en';
    lang = l;
    if (remember !== false) { try { localStorage.setItem(STORE, l); } catch (e) {} }
    apply();
    try { window.dispatchEvent(new CustomEvent('rc:lang', { detail: l })); } catch (e) {}
  }

  function fromCode(code) {
    code = String(code || '').toLowerCase().split('-')[0];
    if (code === 'tr') return 'tr';
    return RU_LIKE.indexOf(code) !== -1 ? 'ru' : 'en';
  }

  function saved() {
    try { var v = localStorage.getItem(STORE); return SUPPORTED.indexOf(v) !== -1 ? v : null; } catch (e) { return null; }
  }

  // The platform language is used only until the player picks one manually.
  function useSdk(sdk) {
    if (saved()) return;
    try {
      var code = sdk && sdk.environment && sdk.environment.i18n && sdk.environment.i18n.lang;
      if (code) set(fromCode(code), false);
    } catch (e) {}
  }

  window.RCI18N = {
    set: function (l) { set(l, true); },
    get: function () { return lang; },
    useSdk: useSdk,
    tr: function (s) { return lang === 'ru' ? s : toEn(s); }
  };

  lang = saved() || fromCode(navigator.language || navigator.userLanguage);
  if (store) {
    observe();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
    else apply();
  }
})();
