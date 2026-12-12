/* Response structures with guidance on when to use each, step hints and an original labelled example answer. Pure data. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});

  const structures = [
    {
      id: 'prep', name: 'PREP', chip: 'PREP',
      when: 'Point, Reason, Example, Point. The safest all-rounder for opinion questions.',
      steps: [['Point', 'State your answer in one sentence.'], ['Reason', 'Give the main reason you believe it.'], ['Example', 'Prove it with a short story or specific case.'], ['Point', 'Restate your answer, sharper than before.']],
      example: {
        question: 'Should every adult learn to cook?',
        parts: [
          ['Point', 'Yes. Every adult should be able to cook at least five simple meals.'],
          ['Reason', 'Cooking is the one skill that saves money, protects your health and brings people together, all at once.'],
          ['Example', 'When my flatmate lost his job, he stopped buying takeaways and learned a curry, a soup and a pasta bake. Within a month he had saved enough to cover his phone bill, and our Sunday dinners became the best night of the week.'],
          ['Point', 'So learn five meals. Not to become a chef, but to look after yourself and the people around you.']
        ]
      }
    },
    {
      id: 'past', name: 'Past · Present · Future', chip: 'Past · Present · Future',
      when: 'Great for questions about change, trends, habits or “how has…” topics. Time order gives you an automatic structure.',
      steps: [['Past', 'How things were, or how you used to think.'], ['Present', 'How they are now, and what changed.'], ['Future', 'Where it is heading, or what you would do next.']],
      example: {
        question: 'How has the way we communicate changed?',
        parts: [
          ['Past', 'When I was growing up, a phone call meant standing in the hallway, hoping nobody picked up the other extension.'],
          ['Present', 'Today I can message ten people at once, yet I sometimes go a whole day without hearing a single voice.'],
          ['Future', 'I think the next shift will be back towards quality: fewer messages, more real conversations. My prediction is that the most valued skill of the next decade will be the one we are practising right now, speaking well, face to face.']
        ]
      }
    },
    {
      id: 'star', name: 'STAR', chip: 'STAR',
      when: 'Situation, Task, Action, Result. Built for “tell us about a time…” questions and job interviews.',
      steps: [['Situation', 'Set the scene in one or two sentences.'], ['Task', 'What you had to achieve, or the problem you faced.'], ['Action', 'What you did. Say “I”, and be specific.'], ['Result', 'What happened, and what you learned.']],
      example: {
        question: 'Tell us about a time you solved a problem under pressure.',
        parts: [
          ['Situation', 'Two hours before a client presentation, our projector died and the venue had no spare.'],
          ['Task', 'I was presenting, so it was on me to keep the meeting on track.'],
          ['Action', 'I printed the five key charts, handed them round, and turned the talk into a conversation around the table.'],
          ['Result', 'The client called it the most engaging pitch they had seen, and we won the contract. I learned that the message matters more than the slides.']
        ]
      }
    },
    {
      id: 'psb', name: 'Problem · Solution · Benefit', chip: 'Problem · Solution · Benefit',
      when: 'Use when asked what you would change, improve, invent or recommend. Ideal for persuading.',
      steps: [['Problem', 'Describe what is wrong, vividly.'], ['Solution', 'Propose one clear fix.'], ['Benefit', 'Paint the picture once the fix is in place.']],
      example: {
        question: 'What would you change about your town?',
        parts: [
          ['Problem', 'Our high street empties at six o’clock. The shops close and the centre feels abandoned.'],
          ['Solution', 'I would hand the empty shopfronts to local makers rent-free for six months, on condition they stay open until eight.'],
          ['Benefit', 'People would have a reason to linger after work, makers would get a real shop to test their ideas, and landlords would end up with tenants instead of boarded-up windows. One small change, and the whole street comes back to life.']
        ]
      }
    },
    {
      id: 'verdict', name: 'Both sides · Verdict', chip: 'Both sides · Verdict',
      when: 'For “is it better to…” and debate questions. Weigh both sides fairly, then commit to a clear verdict.',
      steps: [['Side one', 'Make the best case for the first option.'], ['Side two', 'Make the best case for the other.'], ['Verdict', 'Choose, and give the deciding reason.']],
      example: {
        question: 'Is it better to travel alone or with others?',
        parts: [
          ['Side one', 'Travelling alone gives you total freedom. You change plans on a whim, and you meet locals because you have to.'],
          ['Side two', 'Travelling with others means shared memories, someone to laugh with when the train is cancelled, and help when things go wrong.'],
          ['Verdict', 'On balance: travel alone once, because it teaches you who you are. Then travel with others for the rest of your life, because it is more fun to share what you have learned.']
        ]
      }
    },
    {
      id: 'three', name: 'Rule of three', chip: 'Rule of three',
      when: 'Three points are easy to say and easy to remember. Works for almost any “what makes…” question.',
      steps: [['Opening', 'Promise three things.'], ['One · Two · Three', 'Give each point a sentence or two.'], ['Close', 'Repeat the three in a single line.']],
      example: {
        question: 'What makes a great leader?',
        parts: [
          ['Opening', 'A great leader does three things well.'],
          ['One', 'They listen before they decide, so people feel heard.'],
          ['Two', 'They make the hard call when it is needed, and they explain why.'],
          ['Three', 'They give credit away and take the blame themselves.'],
          ['Close', 'Listen, decide, protect. A manager who does those three things is one people will follow anywhere.']
        ]
      }
    },
    {
      id: 'story', name: 'Story', chip: 'Story',
      when: 'Beginning, middle, end. Best for personal questions, memories and “describe a moment” topics.',
      steps: [['Beginning', 'Set the scene: who, where, when.'], ['Middle', 'The turning point or complication.'], ['End', 'How it turned out, and what it taught you.']],
      example: {
        question: 'Describe a moment that changed your mind.',
        parts: [
          ['Beginning', 'I used to think public speaking was a talent you were born with.'],
          ['Middle', 'Then, at my first speaking club, I watched a woman freeze completely on a one-minute topic. Six months later, the same woman won the evening’s prize with a story that had the whole room laughing.'],
          ['End', 'That is when I realised confidence is not a gift; it is a habit. And habits can be practised, one topic at a time.']
        ]
      }
    }
  ];

  /* Structures written for specific drills */
  const drillStructures = [
    {
      id: 'opener', name: 'Quick-start opener', chip: 'Quick-start opener',
      when: 'Echo, Commit, Because, Close. Gets you talking within a second or two — ideal for Rapid Fire.',
      steps: [['Echo', 'Repeat the key words of the question. It buys a second.'], ['Commit', 'Give your answer in one short sentence.'], ['Because', 'Add one reason.'], ['Close', 'Finish with a single line that repeats your answer.']],
      example: {
        question: 'What makes a great conversation?',
        parts: [
          ['Echo', 'What makes a great conversation? For me, it is simple.'],
          ['Commit', 'Real curiosity about the other person.'],
          ['Because', 'When someone asks a follow-up question, you know they were actually listening.'],
          ['Close', 'So ask the second question. That is where great conversations begin.']
        ]
      }
    },
    {
      id: 'keepgoing', name: 'Keep-going chain', chip: 'Keep-going chain',
      when: 'Point, “And another thing…”, “For example…”, “Which means…”, then loop. Built for No-Hesitation: there is always a next phrase to reach for.',
      steps: [['Point', 'Say what you think in one sentence.'], ['And another thing', 'Add a second detail or reason.'], ['For example', 'Describe one specific moment.'], ['Which means', 'Say why it matters, then loop back to another detail if time remains.']],
      example: {
        question: 'What is your favourite season and why?',
        parts: [
          ['Point', 'My favourite season is autumn.'],
          ['And another thing', 'And another thing I love is the light: low, golden afternoons that make every street look like a film set.'],
          ['For example', 'For example, last October I walked home through the park and the leaves crunched under every step.'],
          ['Which means', 'Which means autumn is the season that slows me down, and I think we all need a season like that.']
        ]
      }
    },
    {
      id: 'wordchain', name: 'Word-chain story', chip: 'Word-chain story',
      when: 'Give each random word a job: scene, problem, turn. Use all the words early, then land the ending.',
      steps: [['Scene', 'Open with the first word to set the scene.'], ['Problem', 'Bring in the second word as a surprise or problem.'], ['Turn', 'Use the third word for the twist.'], ['Ending', 'Link back to the first word for a neat close.']],
      example: {
        question: 'Words: umbrella, penguin, lighthouse',
        parts: [
          ['Scene', 'It was the windiest night of the year, and my umbrella had already turned inside out twice.'],
          ['Problem', 'Then, on the harbour wall, I saw something impossible: a penguin, soaking wet and clearly lost.'],
          ['Turn', 'I followed it along the pier to the old lighthouse, where the keeper laughed and said, “Ah, Percy has escaped from the aquarium again.”'],
          ['Ending', 'I never did fix my umbrella, but I will never forget the night I walked a penguin home.']
        ]
      }
    },
    {
      id: 'abc', name: 'Answer → Bridge → Message', chip: 'Answer · Bridge · Message',
      when: 'The media-training technique for Bridge It: answer briefly and honestly, use a bridging phrase, then deliver your key message.',
      steps: [['Answer', 'Give a short, honest answer in one or two sentences.'], ['Bridge', 'Use a linking phrase to move on.'], ['Message', 'State your key message with a reason or example.'], ['Close', 'Repeat the key message.']],
      example: {
        question: 'What is your ideal Sunday? → Key message: “Small daily habits beat big occasional efforts”',
        parts: [
          ['Answer', 'My ideal Sunday is slow: a long breakfast, a walk, and no alarm.'],
          ['Bridge', 'But what really makes it work is what happens on the other six days.'],
          ['Message', 'Small daily habits beat big occasional efforts. Ten minutes of tidying each evening means Sunday is free, not spent catching up.'],
          ['Close', 'So the perfect Sunday is not planned on Sunday. It is built a little every day.']
        ]
      }
    },
    {
      id: 'pitch', name: 'Mystery Pitch: the five-step sell', chip: 'Hook · Describe · Dramatise · Problem · Ask',
      when: 'For Mystery Pitch: sell any object in a minute. The tips light up in this order while you speak.',
      steps: [['Catchy opener', 'Grab attention: a bold question, a big claim or a dramatic “Stop everything!”'],
        ['Describe it with fun words', 'Make it sound luxurious: “this stapler offers a sleek, metallic, ergonomic grip”.'],
        ['Dramatise the function', 'Describe what it does in an outrageously life-changing way.'],
        ['The problem it solves', 'Name a problem in the listener’s life, and show how this fixes it.'],
        ['Call to action', 'End by telling them what to do: “Grab yours today, while stocks last!”']],
      example: {
        question: 'Sell me a stapler.',
        parts: [
          ['Catchy opener', 'Are you tired of loose papers ruining your life? Stop everything.'],
          ['Describe it with fun words', 'Feast your eyes on the Stapler 3000: a sleek, metallic, ergonomic masterpiece that fits your hand like it was made for you.'],
          ['Dramatise the function', 'With one satisfying click, it binds your documents with the strength of a thousand handshakes.'],
          ['The problem it solves', 'No more lost pages, no more shuffling, no more panic five minutes before the meeting.'],
          ['Call to action', 'Order yours today, and the next pages you staple could change your career.']
        ]
      }
    },
    {
      id: 'flip', name: 'Claim · Reason · Example — then switch', chip: 'Claim · Reason · Example',
      when: 'Use the same three steps for each side in Flip Side, so switching feels automatic.',
      steps: [['Claim', 'State the position in one sentence.'], ['Reason', 'Give the strongest reason for it.'], ['Example', 'Make it concrete with one example.'], ['Switch', 'Signal the change, then repeat the three steps for the other side.']],
      example: {
        question: 'Should museums be free?',
        parts: [
          ['FOR · Claim', 'Yes, museums should be free.'],
          ['FOR · Reason', 'Culture belongs to everyone, not just people who can afford a ticket.'],
          ['FOR · Example', 'Imagine a family who would never spend forty pounds on a day out. Free entry turns a rainy Saturday into their first visit to see real dinosaur bones.'],
          ['Switch', 'Now let me argue the opposite.'],
          ['AGAINST · Claim', 'No, a small charge makes sense.'],
          ['AGAINST · Reason', 'Museums need money to care for collections and put on new exhibitions.'],
          ['AGAINST · Example', 'A modest ticket could fund the very exhibition that brings people back next year.']
        ]
      }
    }
  ];

  /* Which structures and phrases each activity shows on its Play screen. */
  const GENERAL_TIPS = ['Repeat or rephrase the question to buy a second.', 'Commit to one clear point before you know your example.', 'Breathe instead of saying “um”.', 'Finish by returning to your point, then stop.'];
  const drillGuides = {
    rapidFire: { structures: ['opener', 'prep', 'three'], tipsTitle: 'Quick openers', tips: ['“My first thought is…”', '“The short answer is…”', '“Honestly, I would say…”', '“It depends — but for me…”', 'Start with your answer; the reason can follow.'] },
    noHesitation: { structures: ['keepgoing', 'three', 'past'], tipsTitle: 'Keep-going phrases', tips: ['“And another thing…”', '“What is more…”', '“For example…”', '“Which reminds me…”', '“The reason that matters is…”', 'If you stall, describe a detail: a place, a person, a sound.'] },
    threeWords: { structures: ['wordchain', 'story'], tipsTitle: 'Story linking phrases', tips: ['“It all started when…”', '“Then, out of nowhere…”', '“That is when I noticed…”', '“In the end…”', 'Use every word in the first half, so you are not racing at the end.'] },
    bridge: { structures: ['abc', 'prep'], tipsTitle: 'Bridging phrases', tips: ['“What really matters here is…”', '“That connects to something bigger…”', '“The bigger point is…”', '“Which brings me to…”', 'Keep the answer short: the message is the goal.'] },
    mysteryPitch: { structures: ['pitch', 'psb'], tipsTitle: 'Pitch power phrases', tips: ['“Stop everything. This changes everything.”', '“Feast your eyes on…”', '“Never again will you…”', '“Imagine a world where…”', '“Grab yours today, while stocks last!”', 'Go big: the more outrageous the claim, the more fun it is.'] },
    flipSide: { structures: ['flip', 'verdict'], tipsTitle: 'Switching phrases', tips: ['“Now let me argue the opposite.”', '“To be fair to the other side…”', '“The strongest argument against is…”', '“On the other hand…”', 'Argue each side as if you believe it.'] },
    quickImpromptu: { structures: ['prep', 'past', 'star', 'psb', 'verdict', 'three', 'story'], tipsTitle: 'Stuck? Rescue openers', tips: ['“My first thought is…”', '“The reason I say that is…”', 'Give a personal example.', 'Finish with “So ultimately…”'] },
    roulette: { structures: ['opener', 'prep', 'keepgoing', 'wordchain', 'abc', 'flip'], tipsTitle: 'For any drill', tips: GENERAL_TIPS }
  };

  const FIRST_TEN_SECONDS = [
    'Repeat or rephrase the topic. It buys thinking time and frames your answer.',
    'Commit to one clear point in your opening sentence, even before you know your example.',
    'Stuck? Use a rescue opener: “My first thought is…” or “The way I see it…”.',
    'Pick a structure from the list and say its first step out loud.',
    'Close by returning to your point, then stop and say “thank you”.'
  ];

  const everything = [...structures, ...drillStructures];
  App.structures = { list: structures, byId: Object.fromEntries(everything.map((s) => [s.id, s])), ids: structures.map((s) => s.id), drillStructures, drillGuides, FIRST_TEN_SECONDS };
  if (typeof module !== 'undefined') module.exports = App.structures;
})(typeof window !== 'undefined' ? window : globalThis);
