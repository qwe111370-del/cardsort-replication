// 實驗材料來源：Kuric、Demcak 與 Krajcovic，card-sorting-design（CC BY-NC 4.0）。
(() => {
  const cards = {
  "B": [
    "Account Statements",
    "Balance Transfer",
    "Bereavement Support",
    "Bonds",
    "Budgeting Tools and Resources",
    "Car Insurance Renewal",
    "Cardless Cash Withdrawal",
    "Cheque Payments",
    "Claims",
    "Credit Score",
    "Current Accounts",
    "Daily Savings",
    "Data and Privacy Control",
    "Debit Cards",
    "Debt Management Services",
    "Digital Confidence",
    "Financial Assistance",
    "Financial Education Webinars",
    "Fixed Deposit",
    "Fixed Term Savings",
    "Fixed-rate Credit Card",
    "Fraud Alerts and Monitoring",
    "Fund Performance",
    "Google/Apple Pay",
    "Insurance Coverage Calculator",
    "Interest Rates",
    "International Payments",
    "International Trading",
    "Investment Accounts",
    "ISA Accounts",
    "Life Insurance Coverage",
    "Mobile Banking App",
    "Mortgage Calculator",
    "Mortgage Rates",
    "Online Purchases",
    "Other Borrowing Options",
    "Overdraft Protection",
    "Personal Loan Calculator",
    "Personal Pension",
    "Personalised Financial Advice",
    "Remortgage Options",
    "Retirement Planning Calculator",
    "Rewards Programme",
    "Savings Options",
    "Self-Invested Personal Pension (SIPP)",
    "Stock Trading and Shares",
    "Student account",
    "Student Loan Repayment",
    "Travel Insurance",
    "Trustee Banking"
  ],
  "E": [
    "Air Conditioners",
    "Air Purifiers",
    "Cameras",
    "Chargers",
    "Coffee Makers",
    "Computer Mice",
    "Cookers",
    "Deep Fryers",
    "Desktop Computers",
    "Dishwashers",
    "Drones",
    "E-Readers",
    "Electric Kettles",
    "Electric Toothbrushes",
    "Fans",
    "Freezers",
    "Fridges",
    "Gaming Consoles",
    "Graphic Cards",
    "Hair Dryers",
    "Headphones",
    "Hobs",
    "Irons",
    "Juicers",
    "Keyboards",
    "Kitchen Scales",
    "Laptops",
    "Microphones",
    "Microwave Ovens",
    "Monitors",
    "Musical Instruments",
    "Ovens",
    "PC Games",
    "Phone Cases",
    "Printers",
    "Processors",
    "Radiators",
    "Radios",
    "Scanners",
    "Shavers",
    "Smart Watches",
    "Smartphones",
    "Speakers",
    "Stand Mixers",
    "Tablets",
    "Televisions",
    "Trimmers",
    "Vacuum Cleaners",
    "VR Headsets",
    "Washing Machines"
  ]
};
  const question = (id, en, zh, options, translations) => ({id, en, zh, options, translations});
  const frequency = ['Multiple times a day','At least once a day','At least once a week','At least once a month','Less often'];
  const freqZh = ['一天多次','至少每天一次','至少每週一次','至少每月一次','更少'];
  const demo = [
    question('age','How old are you?','你的年齡是？',['18 - 24','25 - 34','35 - 44','45 - 54','55'],['18–24 歲','25–34 歲','35–44 歲','45–54 歲','55 歲以上']),
    question('gender','Which gender do you identify as?','你的性別認同是？',['Man','Woman','Nonbinary'],['男性','女性','非二元性別']),
    question('education','What is the highest education level you have completed?','你已完成的最高學歷是？',['None completed','Secondary education','High school diploma','Technical/community college','Undergraduate degree','Graduate degree','Doctoral degree'],['未完成任何學程','中等教育','高中畢業','技術學院／社區大學','學士','碩士','博士']),
    question('income','What is your personal income per year, after tax?','你的個人稅後年收入是多少？',['No income','£0 - £9,999','£10,000 - £19,999','£20,000 - £29,999','£30,000 - £39,999','£40,000 - £49,999','£50,000 - £74,999','£75,000 - £100,000','More than £100,000'],['無收入','約新台幣 0–40 萬元','約 40–80 萬元','約 80–120 萬元','約 120–160 萬元','約 160–200 萬元','約 200–300 萬元','約 300–400 萬元','超過約 400 萬元'])
  ];
  const domains = {
    E: question('domain','How often do you visit e-commerce websites selling electronics?','你多久瀏覽一次販售電子產品的電商網站？',frequency,freqZh),
    B: question('domain','How often do you visit your bank’s website or other banks’ websites for personal or business use?','你多久因私人或業務需求瀏覽自己或其他銀行的網站？',frequency,freqZh)
  };
  const crt = [
    question('crt1','A bat and a ball cost £1.10 in total. The bat costs £1.00 more than the ball. How much does the ball cost?','一支球棒和一顆球合計 1.10 英鎊。球棒比球貴 1 英鎊。球多少錢？',['5 pence','10 pence','9 pence','1 pence'],['5 便士','10 便士','9 便士','1 便士']),
    question('crt2','If it takes 5 machines 5 minutes to make 5 widgets, how long would it take 100 machines to make 100 widgets?','若 5 台機器花 5 分鐘製作 5 個零件，100 台機器製作 100 個零件需要多久？',['5 minutes','100 minutes','20 minutes','500 minutes'],['5 分鐘','100 分鐘','20 分鐘','500 分鐘']),
    question('crt3','In a lake, there is a patch of lily pads. Every day, the patch doubles in size. If it takes 48 days for the patch to cover the entire lake, how long would it take for the patch to cover half of the lake?','湖中有一片睡蓮，每天面積都會加倍。若它需要 48 天覆蓋整座湖，覆蓋半座湖需要多久？',['47 days','24 days','12 days','36 days'],['47 天','24 天','12 天','36 天']),
    question('crtSeen','Have you encountered any of the previous three mathematical questions (MQ1 - MQ3) prior to taking this survey?','在這份問卷之前，你看過上述三道數學題中的任何一題嗎？',['Yes','No'],['是','否'])
  ];
  const which = question('crtSeenWhich','If you answered "Yes" to the previous question, elaborate on which specific questions you have encountered. Otherwise, feel free to ignore this question.','若上一題回答「是」，請說明看過哪些題目。此題可略過。');
  const att1 = question('att1','You may love pizza or ice cream. But when we ask you what you would order in the restaurant, you need to choose a salad. Based on the text above, what is a meal you would order in a restaurant?','你可能喜歡披薩或冰淇淋。但當我們問你會在餐廳點什麼時，你需要選擇沙拉。根據上文，你會在餐廳點什麼？',['Pizza','Ice cream','Spaghetti','Salad','Fish and chips','Hamburger','Lasagna','Other'],['披薩','冰淇淋','義大利麵','沙拉','炸魚薯條','漢堡','千層麵','其他']);
  const att2 = question('att2','How many months are there in a year? Even though the correct answer is twelve, make sure to choose the option thirty.','一年有幾個月？雖然正確答案是十二，請務必選擇三十。',['1','7','12','30','365','Other'],['一','七','十二','三十','三百六十五','其他']);
  const feedback = [
    ['labelClarity','How clear or unclear was it to understand the card labels?','卡片標籤的意思清楚嗎？','Very unclear','Very clear','非常不清楚','非常清楚'],
    ['sortDifficulty','How easy or difficult was it to categorise the cards?','將卡片分類容易嗎？','Very difficult','Very easy','非常困難','非常容易'],
    ['concentration','How did you find it to maintain concentration while sorting cards?','分類時維持專注對你而言容易嗎？','Very challenging','Very easy','非常有挑戰性','非常容易'],
    ['timeAmount','How would you rate the amount of time it took you to complete the card sorting activity?','你覺得完成分類所需的時間如何？','Much too long','Much too short','時間太長','時間太短'],
    ['cardQuantity',"What's your opinion of the number of cards that you were asked to sort?",'你覺得需要分類的卡片數量如何？','Too many cards','Too few cards','卡片太多','卡片太少']
  ];
  const big5 = [
    ['tends to be quiet.','通常很安靜。'],['is compassionate, has a soft heart.','有同情心、心腸軟。'],['tends to be disorganized.','做事往往缺乏條理。'],['worries a lot.','經常擔心。'],['is fascinated by art, music, or literature.','對藝術、音樂或文學很著迷。'],['is dominant, acts as a leader.','傾向主導，常擔任領導者。'],['is sometimes rude to others.','有時對人無禮。'],['has difficulty getting started on tasks.','很難開始著手做事。'],['tends to feel depressed, blue.','容易覺得沮喪、憂鬱。'],['has little interest in abstract ideas.','對抽象概念興趣不大。'],['is full of energy.','充滿活力。'],['assumes the best about people.','傾向相信他人有好意。'],['is reliable, can always be counted on.','很可靠，總是值得信賴。'],['is emotionally stable, not easily upset.','情緒穩定，不容易心煩。'],['is original, comes up with new ideas.','有獨創性，常提出新想法。']
  ];
  const welcome = [
    ["Welcome to this research study, and thank you for agreeing to participate. The whole study shouldn't take longer than 20 minutes to complete. Please pay close attention to the instructions to ensure that your participation is valid. If asked to, please answer the questions in as much detail as you can. The more effort you make, the more useful your answers will be to us.",'歡迎參與這項研究，謝謝你同意參加。整個研究應能在 20 分鐘內完成。請仔細閱讀指示，確保你的參與有效。若題目要求說明，請盡可能詳細作答。你的投入能讓回答對我們更有幫助。'],
    ['Please answer honestly, your opinion is what matters the most. Thank you for participating.','請誠實回答，你的意見最為重要。謝謝你的參與。']
  ];
  const steps = [
    [['Take note of the list of cards on the left.','請留意左側的卡片清單。'],['Please, split these cards into categories that feel "right" to you.','請依照你覺得合適的方式將卡片分類。'],["There's no actual right or wrong way to do it. Simply sort them by intuition.",'分類沒有對錯，請依直覺進行。']],
    [['Drag a card from the left and drop it here. This will create a new category.','從左方拖一張卡片並放在這裡，即可建立新類別。']],
    [['To rename a new category, click its title and type.','點選新類別的標題並輸入名稱，即可重新命名。']],
    [['Drop more cards into a category to add more than one card into the group.','將更多卡片放入同一類別。'],['To create more categories, drag cards over empty space and drop them there.','將卡片拖放到空白處可建立更多類別。'],['Once you\'re finished, click "Finish sort" on the right. Enjoy!','完成後請點選右側的「Finish sort」。祝你分類愉快！']]
  ];
  const materials = {cards, demo, domains, crt, which, att1, att2, feedback, big5, welcome, steps,
    scale: ['Disagree strongly','Disagree a little','Neutral; no opinion','Agree a little','Agree strongly'],
    scaleZh: ['非常不同意','有些不同意','中立；無意見','有些同意','非常同意'],
    note: question('note',"Is there anything else you'd like to tell us regarding this study?",'關於本研究，你還有什麼想告訴我們的嗎？'),
    collectors: {ran:'冉云豪',lian:'連顥哲',tseng:'曾孟薰',wang:'王浩宇'}};
  if (typeof module !== 'undefined') module.exports = materials;
  else window.Materials = materials;
})();
