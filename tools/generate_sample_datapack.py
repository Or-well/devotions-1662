#!/usr/bin/env python3
"""
Devotions 1662 — Phase 1 Sample Fixture Generator (tools/generate_sample_datapack.py)

Generates a strictly non-copyrighted, public-domain / synthetic Phase 1 two-sample-day
dataset into a local (gitignored) working directory (default: my-local-datapack/normalized)
for end-to-end verification of:
  1. JSONL / OSIS / USFM -> bibles.sqlite compilation
  2. Half-verse splitting (Sample Day 1: 2026-03-29 Palm Sunday, 1961 Year II, John 12:20-36a)
  3. Apocrypha + CUV fallback (Sample Day 2: 2026-10-28 St. Simon & St. Jude, 1662 civil, Wis 1:1-7)
  4. Versification remaps (rsv2ce Sus 1 -> Dan 13, Dan 3:24-30 -> Dan 3:91-97)
  5. IVP pointing notation (| || • * § 3), Glossary terms, and all 4 office skeletons

NOTE: Contains NO copyrighted 1662 IE, NRSVue, RSV-2CE, RCUV, or HKSKH texts.
All sample texts are public-domain 1662/KJV/CUV excerpts or synthetic schema fixtures.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

OFFICE_FLOW = {
    "morning_prayer": [
        {"slot": "opening_sentence", "type": "dynamic_sentence"},
        {"slot": "exhortation", "type": "static_prayer", "collapsible": True},
        {"slot": "general_confession", "type": "static_prayer"},
        {
            "slot": "absolution",
            "type": "role_conditional",
            "priest": "priest_absolution",
            "lay": "collect_trinity_21_or_omit",
        },
        {"slot": "lords_prayer", "type": "static_prayer"},
        {"slot": "preces", "type": "versicle_response"},
        {
            "slot": "invitatory",
            "type": "conditional_canticle",
            "default": "venite",
            "zh_variant": "venite_hkskh",
            "rules": [
                {"when": "is_easter_day", "use": "easter_anthems"},
                {"when": "is_day_19", "use": None},
            ],
        },
        {"slot": "psalms", "type": "dynamic_psalter", "supports_pointing": True},
        {"slot": "lesson_1", "type": "dynamic_scripture"},
        {
            "slot": "canticle_1",
            "type": "canticle_choice",
            "default": "te_deum",
            "options": ["te_deum", "benedicite"],
        },
        {"slot": "lesson_2", "type": "dynamic_scripture"},
        {
            "slot": "canticle_2",
            "type": "canticle_choice",
            "default": "benedictus",
            "options": ["benedictus", "jubilate"],
            "rules": [
                {
                    "when": "lesson_2_contains_luke_1_39_80_or_st_john_baptist",
                    "force": "jubilate",
                }
            ],
        },
        {
            "slot": "creed",
            "type": "conditional_prayer",
            "default": "apostles_creed",
            "rules": [{"when": "is_athanasian_feast", "use": "athanasian_creed"}],
        },
        {
            "slot": "salutation",
            "type": "role_conditional",
            "priest": "dominus_vobiscum",
            "lay": "domine_exaudi",
        },
        {"slot": "lesser_litany_and_suffrages", "type": "versicle_response"},
        {"slot": "collect_of_the_day", "type": "dynamic_collect"},
        {"slot": "commemoration_collects", "type": "dynamic_collect_list"},
        {"slot": "collect_for_peace_mp", "type": "static_prayer"},
        {"slot": "collect_for_grace", "type": "static_prayer"},
        {"slot": "the_litany", "type": "conditional_block", "condition": "is_litany_day"},
        {
            "slot": "prayers_for_state_and_clergy",
            "type": "conditional_block",
            "condition": "not_litany_day",
        },
        {
            "slot": "prayer_all_conditions",
            "type": "conditional_block",
            "condition": "not_litany_day",
        },
        {"slot": "general_thanksgiving", "type": "static_prayer", "optional": True},
        {
            "slot": "additional_prayers_drawer",
            "type": "optional_drawer",
            "source": "en_1662_ie_extras",
        },
        {
            "slot": "prayer_of_chrysostom",
            "type": "conditional_block",
            "condition": "not_litany_full_text",
        },
        {
            "slot": "the_grace",
            "type": "conditional_block",
            "condition": "not_litany_full_text",
        },
    ],
    "evening_prayer": [
        {"slot": "opening_sentence", "type": "dynamic_sentence"},
        {"slot": "exhortation", "type": "static_prayer", "collapsible": True},
        {"slot": "general_confession", "type": "static_prayer"},
        {
            "slot": "absolution",
            "type": "role_conditional",
            "priest": "priest_absolution",
            "lay": "collect_trinity_21_or_omit",
        },
        {"slot": "lords_prayer", "type": "static_prayer"},
        {"slot": "preces", "type": "versicle_response"},
        {"slot": "psalms", "type": "dynamic_psalter", "supports_pointing": True},
        {"slot": "lesson_1", "type": "dynamic_scripture"},
        {
            "slot": "canticle_1_ep",
            "type": "canticle_choice",
            "default": "magnificat",
            "options": ["magnificat", "cantate_domino"],
            "rules": [{"when": "is_day_19", "disable": ["cantate_domino"]}],
        },
        {"slot": "lesson_2", "type": "dynamic_scripture"},
        {
            "slot": "canticle_2_ep",
            "type": "canticle_choice",
            "default": "nunc_dimittis",
            "options": ["nunc_dimittis", "deus_misereatur"],
            "rules": [{"when": "is_day_12", "disable": ["deus_misereatur"]}],
        },
        {"slot": "creed", "type": "static_prayer", "prayer_id": "apostles_creed"},
        {
            "slot": "salutation",
            "type": "role_conditional",
            "priest": "dominus_vobiscum",
            "lay": "domine_exaudi",
        },
        {"slot": "lesser_litany_and_suffrages", "type": "versicle_response"},
        {"slot": "collect_of_the_day", "type": "dynamic_collect"},
        {"slot": "commemoration_collects", "type": "dynamic_collect_list"},
        {"slot": "collect_for_peace_ep", "type": "static_prayer"},
        {"slot": "collect_for_aid_against_perils", "type": "static_prayer"},
        {"slot": "prayers_for_state_and_clergy", "type": "static_prayer"},
        {"slot": "prayer_all_conditions", "type": "static_prayer"},
        {"slot": "general_thanksgiving", "type": "static_prayer", "optional": True},
        {
            "slot": "additional_prayers_drawer",
            "type": "optional_drawer",
            "source": "en_1662_ie_extras",
        },
        {"slot": "prayer_of_chrysostom", "type": "static_prayer"},
        {"slot": "the_grace", "type": "static_prayer"},
    ],
    "compline": [
        {"slot": "compline_opening", "type": "versicle_response"},
        {"slot": "compline_confession", "type": "static_prayer"},
        {"slot": "psalms", "type": "dynamic_psalter", "supports_pointing": True},
        {"slot": "compline_hymn", "type": "static_prayer"},
        {"slot": "compline_lesson", "type": "static_prayer"},
        {"slot": "compline_nunc_dimittis", "type": "static_prayer"},
        {"slot": "compline_prayers", "type": "versicle_response"},
        {"slot": "compline_collect", "type": "static_prayer"},
        {"slot": "compline_blessing", "type": "static_prayer"},
    ],
    "family_prayer": [
        {"slot": "family_opening", "type": "static_prayer"},
        {"slot": "lords_prayer", "type": "static_prayer"},
        {"slot": "collect_of_the_day", "type": "dynamic_collect"},
        {"slot": "family_intercession", "type": "static_prayer"},
        {"slot": "the_grace", "type": "static_prayer"},
    ],
}

SAMPLE_PRAYERS = {
    "opening_sentence": {
        "id": "opening_sentence",
        "title": {"en": "Opening Sentences", "zh": "宣召经句"},
        "rubric": {
            "en": "At the beginning of Morning Prayer the Minister shall read with a loud voice some one or more of these Sentences of the Scriptures.",
            "zh": "早祷礼开始，诵读以下圣经宣召经句一节或数节。",
        },
        "body": {
            "en": "The sacrifices of God are a broken spirit: a broken and a contrite heart, O God, thou wilt not despise. (Psalm 51:17)",
            "zh": "神所要的祭，就是忧伤的灵；神啊，忧伤痛悔的心，你必不轻看。（诗篇 51:17）",
        },
    },
    "exhortation": {
        "id": "exhortation",
        "title": {"en": "The Exhortation", "zh": "劝众文"},
        "rubric": {
            "en": "Dearly beloved brethren, the Scripture moveth us in sundry places to acknowledge and confess our manifold sins and wickedness.",
            "zh": "可折叠诵读：劝勉会众省察认罪。",
        },
        "body": {
            "en": "Dearly beloved brethren, the Scripture moveth us in sundry places to acknowledge and confess our manifold sins and wickedness; and that we should not dissemble nor cloke them before the face of Almighty God our heavenly Father.",
            "zh": "亲爱的弟兄姊妹，圣经在多处劝勉我们，当在全能的天父上帝面前承认我们的诸般罪过，不可隐瞒遮掩，乃当以谦卑痛悔顺服之心认罪，使我们赖主无穷的慈悲良善得蒙赦免。",
        },
    },
    "general_confession": {
        "id": "general_confession",
        "title": {"en": "A General Confession", "zh": "公认罪文"},
        "rubric": {
            "en": "To be said of the whole Congregation, all kneeling.",
            "zh": "众跪同诵。",
        },
        "body": {
            "en": "Almighty and most merciful Father; We have erred, and strayed from thy ways like lost sheep. We have followed too much the devices and desires of our own hearts. We have offended against thy holy laws. We have left undone those things which we ought to have done; And we have done those things which we ought not to have done; And there is no health in us. But thou, O Lord, have mercy upon us, miserable offenders. Spare thou them, O God, which confess their faults. Restore thou them that are penitent; According to thy promises declared unto mankind in Christ Jesu our Lord. And grant, O most merciful Father, for his sake; That we may hereafter live a godly, righteous, and sober life, To the glory of thy holy Name. Amen.",
            "zh": "全能最慈悲的天父，我们离开你的正道，迷失如同亡羊。我们常随己心之欲念，违背你的圣律；当行者未行，不当行者反行，我们里面并无良善健康。主啊，求你怜悯我们这可怜的罪人；上帝啊，求你宽恕认罪者，复兴悔改者，正如你借我主耶稣基督向世人所应许的。最慈悲的天父啊，求你因基督之故，赐我们今后度敬虔、公义、节制的生活，荣耀你的圣名。阿们。",
        },
    },
    "priest_absolution": {
        "id": "priest_absolution",
        "title": {"en": "The Absolution, or Remission of Sins", "zh": "赦罪文（司铎宣读）"},
        "rubric": {
            "en": "To be pronounced by the Priest alone, standing; the people still kneeling.",
            "zh": "由司铎独起立宣读，会众仍跪。",
        },
        "body": {
            "en": "Almighty God, the Father of our Lord Jesus Christ, who desireth not the death of a sinner, but rather that he may turn from his wickedness, and live; hath given power, and commandment, to his Ministers, to declare and pronounce to his people, being penitent, the Absolution and Remission of their sins.",
            "zh": "全能的上帝、我主耶稣基督之父，不愿罪人死亡，惟愿其离恶而活，已赐权柄与命令予其圣职人员，向悔改之百姓宣告赦免其罪。",
        },
    },
    "collect_trinity_21_or_omit": {
        "id": "collect_trinity_21_or_omit",
        "title": {"en": "Prayer for Pardon (Lay Mode)", "zh": "求赦祷文（平信徒独诵模式）"},
        "rubric": {
            "en": "In Lay / Private Devotion mode, the Collect for the Twenty-first Sunday after Trinity is said in place of the Priest's Absolution.",
            "zh": "平信徒独诵模式：以三一后第二十一主日祝文替代司铎赦罪文。",
        },
        "body": {
            "en": "Grant, we beseech thee, merciful Lord, to thy faithful people pardon and peace, that they may be cleansed from all their sins, and serve thee with a quiet mind; through Jesus Christ our Lord. Amen.",
            "zh": "慈悲的主啊，求你赐给忠信子民赦免与平安，使我们脱离一切罪污，以平静安稳之心事奉你；这都是靠我主耶稣基督而求。阿们。",
        },
    },
    "lords_prayer": {
        "id": "lords_prayer",
        "title": {"en": "The Lord's Prayer", "zh": "主祷文"},
        "body": {
            "en": "Our Father, which art in heaven, Hallowed be thy Name. Thy kingdom come. Thy will be done in earth, As it is in heaven. Give us this day our daily bread. And forgive us our trespasses, As we forgive them that trespass against us. And lead us not into temptation, But deliver us from evil. For thine is the kingdom, The power, and the glory, For ever and ever. Amen.",
            "zh": "我们在天上的父，愿人都尊你的名为圣。愿你的国降临。愿你的旨意行在地上，如同行在天上。我们日用的饮食，今日赐给我们。免我们的债，如同我们免了人的债。不叫我们遇见试探，救我们脱离凶恶。因为国度、权柄、荣耀，全是你的，直到永远。阿们。",
        },
    },
    "preces": {
        "id": "preces",
        "title": {"en": "Preces (Versicles & Responses)", "zh": "启应文"},
        "lines": [
            {"speaker": "V", "text": {"en": "O Lord, open thou our lips.", "zh": "主啊，求你开启我们的嘴唇。"}},
            {"speaker": "R", "text": {"en": "And our mouth shall shew forth thy praise.", "zh": "我们的口就传扬赞美你的话。"}},
            {"speaker": "V", "text": {"en": "O God, make speed to save us.", "zh": "上帝啊，求你速速拯救我们。"}},
            {"speaker": "R", "text": {"en": "O Lord, make haste to help us.", "zh": "主啊，求你快快帮助我们。"}},
            {"speaker": "V", "text": {"en": "Glory be to the Father, and to the Son, and to the Holy Ghost;", "zh": "但愿荣耀归于圣父、圣子、圣灵；"}},
            {"speaker": "R", "text": {"en": "As it was in the beginning, is now, and ever shall be: world without end. Amen.", "zh": "起初这样，现在这样，以后也这样，永无穷尽。阿们。"}},
            {"speaker": "V", "text": {"en": "Praise ye the Lord.", "zh": "你们要赞美主。"}},
            {"speaker": "R", "text": {"en": "The Lord's Name be praised.", "zh": "主的名应当赞美。"}},
        ],
    },
    "venite": {
        "id": "venite",
        "title": {"en": "Venite, exultemus Domino (Psalm 95)", "zh": "皆来颂（诗篇 95）"},
        "pointed_en": [
            "O COME, let us sing | unto the | Lord : * let us heartily rejoice in the | strength of | our sal- | vation.",
            "Let us come before his presence with | thanks- • | giving : * and shew ourselves | glad in | him with | psalms.",
            "For the Lord is a | great • | God : * and a great | King a- | bove all | gods.",
        ],
        "body": {
            "en": "O come, let us sing unto the Lord: let us heartily rejoice in the strength of our salvation.\nLet us come before his presence with thanksgiving: and shew ourselves glad in him with psalms.",
            "zh": "来啊，我们要向耶和华歌唱，向拯救我们的磐石欢呼。\n我们要来感谢他，用诗歌向他欢呼。",
        },
    },
    "venite_hkskh": {
        "id": "venite_hkskh",
        "title": {"en": "Venite (with Ps 96 Appendix)", "zh": "皆来颂（附诗篇 96 末二节）"},
        "body": {
            "en": "O come, let us sing unto the Lord: let us heartily rejoice in the strength of our salvation.",
            "zh": "来啊，我们要向主歌唱，向拯救我们的磐石欢呼。\n（示例底本注：正式本地数据包导入《黑皮公祷书》时，末尾附诗篇九十六篇两节。）",
        },
    },
    "easter_anthems": {
        "id": "easter_anthems",
        "title": {"en": "Easter Anthems (Pascha nostrum)", "zh": "复活节颂歌"},
        "rubric": {
            "en": "Upon Easter Day, instead of the Venite, these Anthems shall be sung or said.",
            "zh": "复活节早祷以本颂歌替代《皆来颂》。",
        },
        "body": {
            "en": "Christ our passover is sacrificed for us: therefore let us keep the feast. Christ being raised from the dead dieth no more: death hath no more dominion over him.",
            "zh": "我们逾越节的羔羊基督已经被杀献祭了，所以我们守这节。基督既从死里复活，就不再死，死也不再作他的主了。",
        },
    },
    "te_deum": {
        "id": "te_deum",
        "title": {"en": "Te Deum Laudamus", "zh": "赞美诗（圣安波罗修颂）"},
        "body": {
            "en": "We praise thee, O God: we acknowledge thee to be the Lord.\nAll the earth doth worship thee: the Father everlasting.",
            "zh": "上帝啊，我们赞美你，承认你为主。\n全地都敬拜你，永在的圣父。",
        },
    },
    "benedicite": {
        "id": "benedicite",
        "title": {"en": "Benedicite, omnia opera", "zh": "万物颂"},
        "body": {
            "en": "O all ye Works of the Lord, bless ye the Lord: praise him, and magnify him for ever.",
            "zh": "主一切所造之物啊，你们都要称颂主，赞美他，尊崇他，直到永远。",
        },
    },
    "benedictus": {
        "id": "benedictus",
        "title": {"en": "Benedictus (Luke 1:68–79)", "zh": "撒迦利亚颂"},
        "body": {
            "en": "Blessed be the Lord God of Israel: for he hath visited, and redeemed his people.",
            "zh": "主以色列的上帝是应当称颂的，因他眷顾他的百姓，为他们施行救赎。",
        },
    },
    "jubilate": {
        "id": "jubilate",
        "title": {"en": "Jubilate Deo (Psalm 100)", "zh": "欢呼颂（诗篇 100）"},
        "body": {
            "en": "O be joyful in the Lord, all ye lands: serve the Lord with gladness, and come before his presence with a song.",
            "zh": "普天下当向主欢呼！你们当乐意事奉主，当来向他歌唱。",
        },
    },
    "magnificat": {
        "id": "magnificat",
        "title": {"en": "Magnificat (Luke 1:46–55)", "zh": "尊主颂"},
        "body": {
            "en": "My soul doth magnify the Lord: and my spirit hath rejoiced in God my Saviour.",
            "zh": "我心尊主为大，我灵以上帝我的救主为乐。",
        },
    },
    "cantate_domino": {
        "id": "cantate_domino",
        "title": {"en": "Cantate Domino (Psalm 98)", "zh": "歌颂主恩（诗篇 98）"},
        "body": {
            "en": "O sing unto the Lord a new song: for he hath done marvellous things.",
            "zh": "你们要向主唱新歌，因为他行过奇妙的事。",
        },
    },
    "nunc_dimittis": {
        "id": "nunc_dimittis",
        "title": {"en": "Nunc Dimittis (Luke 2:29–32)", "zh": "西面颂"},
        "body": {
            "en": "Lord, now lettest thou thy servant depart in peace: according to thy word.",
            "zh": "主啊，如今可以照你的话，释放仆人安然去世。",
        },
    },
    "deus_misereatur": {
        "id": "deus_misereatur",
        "title": {"en": "Deus Misereatur (Psalm 67)", "zh": "祈主施恩（诗篇 67）"},
        "body": {
            "en": "God be merciful unto us, and bless us: and shew us the light of his countenance, and be merciful unto us.",
            "zh": "愿上帝怜悯我们，赐福与我们，用脸光照我们。",
        },
    },
    "apostles_creed": {
        "id": "apostles_creed",
        "title": {"en": "The Apostles' Creed", "zh": "使徒信经"},
        "body": {
            "en": "I believe in God the Father Almighty, Maker of heaven and earth: And in Jesus Christ his only Son our Lord... From thence he shall come to judge the quick and the dead.",
            "zh": "我信上帝，全能的父，创造天地的主。我信我主耶稣基督，上帝的独生子……将来必从那里降临，审判活人死人。",
        },
    },
    "athanasian_creed": {
        "id": "athanasian_creed",
        "title": {"en": "The Creed of Saint Athanasius (Quicunque vult)", "zh": "亚他那修信经"},
        "rubric": {
            "en": "Appointed to be sung or said at Morning Prayer upon the 13 feasts instead of the Apostles' Creed.",
            "zh": "按 1662 规章，于圣诞、显现等十三大节日早祷替代《使徒信经》。",
        },
        "body": {
            "en": "Whosoever will be saved: before all things it is necessary that he hold the Catholick Faith.",
            "zh": "凡愿得救者，首先必须持守大公教会之信仰。",
        },
    },
    "dominus_vobiscum": {
        "id": "dominus_vobiscum",
        "title": {"en": "Salutation (Priest Mode)", "zh": "问安启应（司铎模式）"},
        "lines": [
            {"speaker": "V", "text": {"en": "The Lord be with you.", "zh": "愿主与你们同在。"}},
            {"speaker": "R", "text": {"en": "And with thy spirit.", "zh": "愿主也与你的心灵同在。"}},
        ],
    },
    "domine_exaudi": {
        "id": "domine_exaudi",
        "title": {"en": "Salutation (Lay Mode)", "zh": "独诵启应（平信徒模式）"},
        "lines": [
            {"speaker": "V", "text": {"en": "O Lord, hear our prayer.", "zh": "主啊，求你垂听我们的祷告。"}},
            {"speaker": "R", "text": {"en": "And let our cry come unto thee.", "zh": "愿我们的呼求达到你面前。"}},
        ],
    },
    "lesser_litany_and_suffrages": {
        "id": "lesser_litany_and_suffrages",
        "title": {"en": "The Lesser Litany & Suffrages", "zh": "小祈祷文与代祷启应"},
        "lines": [
            {"speaker": "V", "text": {"en": "Lord, have mercy upon us.", "zh": "求主怜悯我们。"}},
            {"speaker": "R", "text": {"en": "Christ, have mercy upon us.", "zh": "求基督怜悯我们。"}},
            {"speaker": "V", "text": {"en": "Lord, have mercy upon us.", "zh": "求主怜悯我们。"}},
            {"speaker": "V", "text": {"en": "O Lord, shew thy mercy upon us.", "zh": "主啊，求你向我们施慈爱。"}},
            {"speaker": "R", "text": {"en": "And grant us thy salvation.", "zh": "将你的救恩赐给我们。"}},
        ],
    },
    "collect_for_peace_mp": {
        "id": "collect_for_peace_mp",
        "title": {"en": "The Second Collect, for Peace", "zh": "早祷第二祝文（求平安）"},
        "body": {
            "en": "O God, who art the author of peace and lover of concord, in knowledge of whom standeth our eternal life, whose service is perfect freedom; Defend us thy humble servants in all assaults of our enemies.",
            "zh": "上帝啊，你是赐平安、爱和睦之主，认识你便是永生，事奉你乃是完全的自由；求你保护我们谦卑的仆人，脱离仇敌一切的攻击。",
        },
    },
    "collect_for_grace": {
        "id": "collect_for_grace",
        "title": {"en": "The Third Collect, for Grace", "zh": "早祷第三祝文（求恩典）"},
        "body": {
            "en": "O Lord, our heavenly Father, Almighty and everlasting God, who hast safely brought us to the beginning of this day; Defend us in the same with thy mighty power; and grant that this day we fall into no sin, neither run into any kind of danger.",
            "zh": "主、我们在天上的父，全能永生的上帝，你既平安引领我们到今日之始，求你今日以大能护卫我们，使我们不致陷于罪恶，也不遭遇任何危险。",
        },
    },
    "collect_for_peace_ep": {
        "id": "collect_for_peace_ep",
        "title": {"en": "The Second Collect at Evening Prayer", "zh": "晚祷第二祝文（求平安）"},
        "body": {
            "en": "O God, from whom all holy desires, all good counsels, and all just works do proceed; Give unto thy servants that peace which the world cannot give.",
            "zh": "一切圣善的愿望、良善的谋略、公义的行为，皆出于你的上帝啊，求你将世人不能赐的平安赐给你的仆人。",
        },
    },
    "collect_for_aid_against_perils": {
        "id": "collect_for_aid_against_perils",
        "title": {"en": "The Third Collect, for Aid against all Perils", "zh": "晚祷第三祝文（求免危难）"},
        "body": {
            "en": "Lighten our darkness, we beseech thee, O Lord; and by thy great mercy defend us from all perils and dangers of this night; for the love of thy only Son, our Saviour, Jesus Christ. Amen.",
            "zh": "主啊，求你照亮我们的黑暗，以大慈悲保护我们今夜脱离一切危难；这都是因你独生子我救主耶稣基督的爱。阿们。",
        },
    },
    "the_litany": {
        "id": "the_litany",
        "title": {"en": "The Litany", "zh": "大祈祷文"},
        "is_full_text": True,
        "rubric": {
            "en": "To be sung or said after Morning Prayer upon Sundays, Wednesdays, and Fridays. When said in full, it concludes with the Prayer of St. Chrysostom and The Grace.",
            "zh": "主日、周三、周五早祷诵读；收录全文时末尾已含《圣金口约翰祷文》与《祝祷》，系统自动去重。",
        },
        "body": {
            "en": "O God the Father, of heaven: have mercy upon us miserable sinners.\nO God the Son, Redeemer of the world: have mercy upon us miserable sinners.\nO God the Holy Ghost, proceeding from the Father and the Son: have mercy upon us miserable sinners.\n(Concludes with Prayer of St. Chrysostom and The Grace.)",
            "zh": "在天上的圣父上帝，求你怜悯我们可怜的罪人。\n救赎世人的圣子上帝，求你怜悯我们可怜的罪人。\n由圣父圣子而出的圣灵上帝，求你怜悯我们可怜的罪人。\n（大祈祷文全文末尾含圣金口约翰祷文与祝祷。）",
        },
    },
    "prayers_for_state_and_clergy": {
        "id": "prayers_for_state_and_clergy",
        "title": {"en": "Prayers for Civil Authority & Clergy", "zh": "为执政者与圣职人员祷文"},
        "body": {
            "en": "Almighty and everlasting God, who alone workest great marvels; Send down upon our Bishops, and Curates, and all Congregations committed to their charge, the healthful Spirit of thy grace; and grant them wealth and peace.",
            "zh": "独行奇事、全能永生的上帝，求你将施恩赐福的圣灵降于众主教、牧师及所托付的众会众身上，赐他们安康平安。",
        },
    },
    "prayer_all_conditions": {
        "id": "prayer_all_conditions",
        "title": {"en": "A Prayer for all Conditions of Men", "zh": "为万民祷文"},
        "body": {
            "en": "O God, the Creator and Preserver of all mankind, we humbly beseech thee for all sorts and conditions of men; that thou wouldest be pleased to make thy ways known unto them, thy saving health unto all nations.",
            "zh": "创造并保全全人类的上帝啊，我们谦卑为世上各类人祈求，愿你使你的道路为他们所知，使你的救恩临于万国。",
        },
    },
    "general_thanksgiving": {
        "id": "general_thanksgiving",
        "title": {"en": "A General Thanksgiving", "zh": "公谢恩文"},
        "body": {
            "en": "Almighty God, Father of all mercies, we thine unworthy servants do give thee most humble and hearty thanks for all thy goodness and loving-kindness to us, and to all men.",
            "zh": "全能的上帝、众恩慈之父，我们不配的仆人，因你向我们和万民所施的一切恩惠慈爱，向你献上最谦卑衷心的感谢。",
        },
    },
    "prayer_of_chrysostom": {
        "id": "prayer_of_chrysostom",
        "title": {"en": "A Prayer of St. Chrysostom", "zh": "圣金口约翰祷文"},
        "body": {
            "en": "Almighty God, who hast given us grace at this time with one accord to make our common supplications unto thee; Fulfil now, O Lord, the desires and petitions of thy servants, as may be most expedient for them.",
            "zh": "全能的上帝，你此刻赐恩给我们同心合意献上公祷，主啊，求你按最合宜于你仆人的旨意，成全我们的心愿与祈求。",
        },
    },
    "the_grace": {
        "id": "the_grace",
        "title": {"en": "The Grace (2 Corinthians 13:14)", "zh": "祝祷"},
        "body": {
            "en": "The grace of our Lord Jesus Christ, and the love of God, and the fellowship of the Holy Ghost, be with us all evermore. Amen.",
            "zh": "愿我主耶稣基督的恩惠，上帝的慈爱，圣灵的感动，常与我们众人同在，从今直到永远。阿们。",
        },
    },
    "compline_opening": {
        "id": "compline_opening",
        "title": {"en": "Compline Opening (1928 Proposed BCP)", "zh": "夜祷开始启应"},
        "lines": [
            {"speaker": "V", "text": {"en": "The Lord Almighty grant us a quiet night and a perfect end.", "zh": "愿全能的主赐我们安宁之夜与善终。"}},
            {"speaker": "R", "text": {"en": "Amen.", "zh": "阿们。"}},
            {"speaker": "V", "text": {"en": "Brethren, be sober, be vigilant; because your adversary the devil, as a roaring lion, walketh about, seeking whom he may devour.", "zh": "弟兄们，务要谨守警醒，因为你们的仇敌魔鬼，如同吼叫的狮子，遍地游行，寻找可吞吃的人。"}},
        ],
    },
    "compline_confession": {
        "id": "compline_confession",
        "title": {"en": "Confession at Compline", "zh": "夜祷认罪"},
        "body": {
            "en": "We confess to God Almighty, the Father, the Son, and the Holy Ghost, that we have sinned in thought, word, and deed, through our own grievous fault.",
            "zh": "我们在全能的圣父、圣子、圣灵上帝面前承认，我们在思念、言语、行为上因己大过而犯罪。",
        },
    },
    "compline_hymn": {
        "id": "compline_hymn",
        "title": {"en": "Te lucis ante terminum", "zh": "日落前颂（夜祷圣诗）"},
        "body": {
            "en": "Before the ending of the day, Creator of the world, we pray, That with thy wonted favour thou Wouldst be our guard and keeper now.",
            "zh": "白日将尽之际，创造世界之主啊，我们恳求你以常施的慈爱，今夜作我们的护卫与保守。",
        },
    },
    "compline_lesson": {
        "id": "compline_lesson",
        "title": {"en": "Short Lesson (Jeremiah 14:9)", "zh": "夜祷短经课"},
        "body": {
            "en": "Thou, O Lord, art in the midst of us, and we are called by thy name; leave us not, O Lord our God.",
            "zh": "主啊，你仍在我们中间，我们也称为你名下的人，求你不要离开我们。",
        },
    },
    "compline_nunc_dimittis": {
        "id": "compline_nunc_dimittis",
        "title": {"en": "Nunc Dimittis with Antiphon", "zh": "西面颂（配对经）"},
        "body": {
            "en": "Preserve us, O Lord, while waking, and guard us while sleeping, that awake we may watch with Christ, and asleep we may rest in peace.\nLord, now lettest thou thy servant depart in peace: according to thy word.",
            "zh": "主啊，醒时求你护卫我们，睡时求你保守我们，使我们醒时与基督同儆醒，睡时在平安中安息。\n主啊，如今可以照你的话，释放仆人安然去世。",
        },
    },
    "compline_prayers": {
        "id": "compline_prayers",
        "title": {"en": "Compline Suffrages", "zh": "夜祷启应"},
        "lines": [
            {"speaker": "V", "text": {"en": "Into thy hands, O Lord, I commend my spirit.", "zh": "主啊，我将我的灵魂交在你手里。"}},
            {"speaker": "R", "text": {"en": "For thou hast redeemed me, O Lord, thou God of truth.", "zh": "耶和华诚实的上帝啊，你救赎了我。"}},
        ],
    },
    "compline_collect": {
        "id": "compline_collect",
        "title": {"en": "Collect at Compline", "zh": "夜祷祝文"},
        "body": {
            "en": "Visit, we beseech thee, O Lord, this place, and drive from it all the snares of the enemy; let thy holy angels dwell herein to preserve us in peace; and may thy blessing be upon us evermore; through Jesus Christ our Lord. Amen.",
            "zh": "主啊，求你眷顾此地，驱除仇敌一切网罗；愿你圣天使常驻此间，护卫我们平安，愿你赐福常临我们身上；靠我主耶稣基督而求。阿们。",
        },
    },
    "compline_blessing": {
        "id": "compline_blessing",
        "title": {"en": "Blessing", "zh": "寝前祝福"},
        "body": {
            "en": "The Almighty and merciful Lord, the Father, the Son, and the Holy Ghost, bless and preserve us. Amen.",
            "zh": "愿全能慈悲的主，圣父、圣子、圣灵，赐福并保守我们。阿们。",
        },
    },
    "family_opening": {
        "id": "family_opening",
        "title": {"en": "Brief Family Prayer (Busy Day)", "zh": "简式家庭祷告（忙碌日）"},
        "body": {
            "en": "O Lord, we offer unto thee this day our work, our rest, and all that we are; prevent us in all our doings with thy most gracious favour.",
            "zh": "主啊，我们今日将我们的劳作、安息与全人奉献于你，求你以至大恩宠引领我们一切所行。",
        },
    },
    "family_intercession": {
        "id": "family_intercession",
        "title": {"en": "Family Intercession", "zh": "家庭代祷"},
        "body": {
            "en": "Bless, O Lord, our household, our kinsfolk, and all who labour this day, that in quietness and confidence we may abide in thy peace. Amen.",
            "zh": "主啊，求你赐福我们的家庭、亲友及今日一切劳苦之人，使我们在平静安稳中常住在你的平安里。阿们。",
        },
    },
    "extra_for_peace_of_world": {
        "id": "extra_for_peace_of_world",
        "category": "en_1662_ie_extras",
        "title": {"en": "For Peace in the World", "zh": "为世界和平祷文"},
        "body": {
            "en": "O God, who wouldest fold both heaven and earth in a single peace: let the design of thy great love lighten upon the waste of our wraths and sorrows.",
            "zh": "愿天地同归于你平安的上帝啊，求你大爱的旨意光照世间纷争与忧伤。",
        },
    },
    "extra_before_work": {
        "id": "extra_before_work",
        "category": "en_1662_ie_extras",
        "title": {"en": "Before Daily Work (Prevent Us, O Lord)", "zh": "日常工作前祷文"},
        "body": {
            "en": "Prevent us, O Lord, in all our doings with thy most gracious favour, and further us with thy continual help.",
            "zh": "主啊，求你以至大恩宠先行引导我们一切所行，并以你不断的帮助扶持我们。",
        },
    },
}

SAMPLE_COLLECTS = {
    "advent_1": {
        "id": "advent_1",
        "season": "advent",
        "title": {"en": "First Sunday in Advent", "zh": "将临期第一主日祝文"},
        "body": {
            "en": "Almighty God, give us grace that we may cast away the works of darkness, and put upon us the armour of light, now in the time of this mortal life, in which thy Son Jesus Christ came to visit us in great humility.",
            "zh": "全能的上帝啊，求你赐恩给我们，使我们在这必死的今生，就是你圣子耶稣基督曾大谦卑降临眷顾我们的时代，脱去暗昧的行为，带上光明的兵器。",
        },
    },
    "advent_2": {
        "id": "advent_2",
        "season": "advent",
        "title": {"en": "Second Sunday in Advent", "zh": "将临期第二主日祝文"},
        "body": {
            "en": "Blessed Lord, who hast caused all holy Scriptures to be written for our learning: Grant that we may in such wise hear them, read, mark, learn, and inwardly digest them.",
            "zh": "当受称颂的主，你使一切圣经为教训我们而写成：求你赐恩使我们如此聆听、诵读、铭记、研习并内心领受。",
        },
    },
    "ash_wednesday": {
        "id": "ash_wednesday",
        "season": "lent",
        "title": {"en": "Ash Wednesday", "zh": "圣灰星期三祝文"},
        "body": {
            "en": "Almighty and everlasting God, who hatest nothing that thou hast made, and dost forgive the sins of all them that are penitent: Create and make in us new and contrite hearts.",
            "zh": "全能永生的上帝，你不厌弃任何你所造之物，并赦免一切痛悔者之罪：求你在我们里面造出清洁痛悔的新心。",
        },
    },
    "lent_2": {
        "id": "lent_2",
        "season": "lent",
        "title": {"en": "Second Sunday in Lent", "zh": "大斋期第二主日祝文"},
        "body": {
            "en": "Almighty God, who seest that we have no power of ourselves to help ourselves: Keep us both outwardly in our bodies, and inwardly in our souls.",
            "zh": "全能的上帝，你鉴察我们靠自己毫无能力自救：求你护卫我们的身体于外，保守我们的灵魂于内。",
        },
    },
    "palm_sunday": {
        "id": "palm_sunday",
        "season": "lent",
        "title": {"en": "Sunday Next Before Easter (Palm Sunday)", "zh": "棕枝主日（复活节前主日）祝文"},
        "body": {
            "en": "Almighty and everlasting God, who, of thy tender love towards mankind, hast sent thy Son, our Saviour Jesus Christ, to take upon him our flesh, and to suffer death upon the cross, that all mankind should follow the example of his great humility.",
            "zh": "全能永生的上帝，你因对人类深厚的慈爱，差遣你圣子我救主耶稣基督取了人的肉身，在十字架上受死，使全人类得以效法他极大的谦卑。",
        },
    },
    "easter_day": {
        "id": "easter_day",
        "season": "easter",
        "title": {"en": "Easter Day", "zh": "复活节祝文"},
        "body": {
            "en": "Almighty God, who through thine only-begotten Son Jesus Christ hast overcome death, and opened unto us the gate of everlasting life: We humbly beseech thee, that, as by thy special grace preventing us thou dost put into our minds good desires, so by thy continual help we may bring the same to good effect.",
            "zh": "全能的上帝，你借独生子耶稣基督胜过死亡，为我们开启永生之门：我们谦卑恳求你，既以特别恩典先行感动我们心怀善愿，也以你不断的帮助使之成就美果。",
        },
    },
    "easter_1": {
        "id": "easter_1",
        "season": "easter",
        "title": {"en": "First Sunday after Easter", "zh": "复活期第一主日祝文"},
        "body": {
            "en": "Almighty Father, who hast given thine only Son to die for our sins, and to rise again for our justification: Grant us so to put away the leaven of malice and wickedness.",
            "zh": "全能的父，你既赐独生子为我们的罪受死，又为我们称义而复活：求你赐恩使我们除去恶毒邪恶的酵。",
        },
    },
    "epiphany_6": {
        "id": "epiphany_6",
        "season": "epiphany",
        "title": {"en": "Sixth Sunday after the Epiphany", "zh": "显现后第六主日祝文"},
        "body": {
            "en": "O God, whose blessed Son was manifested that he might destroy the works of the devil, and make us the sons of God, and heirs of eternal life.",
            "zh": "上帝啊，你当受称颂的圣子显现，为要除灭魔鬼的作为，使我们成为上帝的儿女与永生的后嗣。",
        },
    },
    "trinity_25": {
        "id": "trinity_25",
        "season": "trinity",
        "title": {"en": "Sunday Next Before Advent (Stir-up Sunday)", "zh": "将临期前主日（激发主日）祝文"},
        "body": {
            "en": "Stir up, we beseech thee, O Lord, the wills of thy faithful people; that they, plenteously bringing forth the fruit of good works, may of thee be plenteously rewarded; through Jesus Christ our Lord. Amen.",
            "zh": "主啊，求你激发你忠信子民的心志，使他们丰盛结出善行的果子，从而得你丰盛的赏赐；靠我主耶稣基督而求。阿们。",
        },
    },
    "st_simon_and_st_jude": {
        "id": "st_simon_and_st_jude",
        "season": "holy_day",
        "title": {"en": "St. Simon and St. Jude, Apostles", "zh": "圣西门与圣犹大日祝文"},
        "body": {
            "en": "O Almighty God, who hast built thy Church upon the foundation of the Apostles and Prophets, Jesus Christ himself being the head corner-stone: Grant us so to be joined together in unity of spirit by their doctrine, that we may be made an holy temple acceptable unto thee.",
            "zh": "全能的上帝，你将教会建造在使徒和先知的根基上，以耶稣基督自己为房角石：求你赐恩使我们借他们的教训在圣灵里合而为一，成为蒙你悦纳的圣殿。",
        },
    },
    "trinity_1": {
        "id": "trinity_1",
        "season": "trinity",
        "title": {"en": "First Sunday after Trinity", "zh": "三一后第一主日祝文"},
        "body": {
            "en": "O God, the strength of all them that put their trust in thee, mercifully accept our prayers; and because through the weakness of our mortal nature we can do no good thing without thee, grant us the help of thy grace.",
            "zh": "上帝啊，你是凡信靠你之人的力量，求你慈悲悦纳我们的祷告；因我们必死之性的软弱，离了你就不能行善，求你赐我们恩典的扶持。",
        },
    },
}

SAMPLE_PSALTER = {
    "edition": "Sample Public-Domain Coverdale & Classical Chinese Fixture",
    "psalms": {
        "1": {
            "number": 1,
            "latin_title": "Beatus vir, qui non abiit",
            "title": {"en": "Psalm 1", "zh": "诗篇 第一篇"},
            "verses": [
                {
                    "verse": 1,
                    "en": "Blessed is the man that hath not walked in the counsel of the ungodly, nor stood in the way of sinners: and hath not sat in the seat of the scornful.",
                    "en_pointed": "BLESSED is the man that hath not walked in the counsel of the ungodly, nor stood in the | way of | sinners : * and hath not sat in the | seat • | of the | scornful.",
                    "zh": "不从恶人的计谋，不站罪人的道路，不坐亵慢人的座位，这人便为有福。",
                },
                {
                    "verse": 2,
                    "en": "But his delight is in the law of the Lord: and in his law will he exercise himself day and night.",
                    "en_pointed": "But his delight is in the | law of the | Lord : * and in his law will he exercise him- | self • | day and | night.",
                    "zh": "惟喜爱主的律法，昼夜思想，这人便为有福。",
                },
            ],
        },
        "132": {
            "number": 132,
            "latin_title": "Memento, Domine",
            "title": {"en": "Psalm 132", "zh": "诗篇 第一三二篇"},
            "verses": [
                {
                    "verse": 1,
                    "en": "Lord, remember David: and all his trouble;",
                    "en_pointed": "LORD, re- | member | David : * and | all • | his • | trouble;",
                    "zh": "主啊，求你记念大卫所受的一切苦难。",
                },
                {
                    "verse": 8,
                    "en": "Arise, O Lord, into thy resting-place: thou, and the ark of thy strength.",
                    "en_pointed": "§ A- | rise, O | Lord, into thy | resting- | place : * 3 thou, and the | ark of | thy • | strength.",
                    "zh": "主啊，求你兴起，和你有能力的约柜同入安息之所。",
                },
            ],
        },
        "139": {
            "number": 139,
            "latin_title": "Domine, probasti",
            "title": {"en": "Psalm 139", "zh": "诗篇 第一三九篇"},
            "verses": [
                {
                    "verse": 1,
                    "en": "O Lord, thou hast searched me out, and known me: thou knowest my down-sitting, and mine up-rising; thou understandest my thoughts long before.",
                    "en_pointed": "O LORD, thou hast searched me | out, and | known me : * thou knowest my down-sitting, and mine up-rising; thou understandest my | thoughts • | long be- | fore.",
                    "zh": "主啊，你已经鉴察我，认识我；我坐下，我起来，你都晓得，你从远处知道我的意念。",
                },
                {
                    "verse": 2,
                    "en": "Thou art about my path, and about my bed: and spiest out all my ways.",
                    "en_pointed": "Thou art about my path, and a- | bout my | bed : * 3 and | spiest out | all my | ways.",
                    "zh": "我行路，我躺卧，你都细察，你也深知我一切所行的。",
                },
            ],
        },
        "142": {
            "number": 142,
            "latin_title": "Voce mea ad Dominum",
            "title": {"en": "Psalm 142", "zh": "诗篇 第一四二篇"},
            "verses": [
                {
                    "verse": 1,
                    "en": "I cried unto the Lord with my voice: yea, even unto the Lord did I make my supplication.",
                    "en_pointed": "I CRIED unto the | Lord with my | voice : * yea, even unto the Lord did I | make my | suppli- | cation.",
                    "zh": "我发声哀告耶和华，发声恳求耶和华。",
                },
                {
                    "verse": 5,
                    "en": "I cried unto thee, O Lord, and said: Thou art my hope, and my portion in the land of the living.",
                    "en_pointed": "I cried unto thee, O | Lord, and | said : * || Thou art my hope, and my portion in the | land • | of the | living.",
                    "zh": "主啊，我曾向你哀求，我说：你是我的避难所，在活人之地，你是我的福分。",
                },
            ],
        },
    },
}

SAMPLE_GLOSSARY = [
    {
        "term": "prevent",
        "variants": ["preventing", "prevented", "preventeth"],
        "definition": {
            "en": "To go before, precede, or anticipate with guidance (from Latin praevenire), not 'to hinder'.",
            "zh": "先行引导、走在前面（源自拉丁语 praevenire），并非现代英语“阻止”之意。",
        },
        "example": "Prevent us, O Lord, in all our doings...",
    },
    {
        "term": "quick",
        "variants": ["quicken"],
        "definition": {
            "en": "Living, alive (as in 'the quick and the dead').",
            "zh": "活人、有生命者（如使徒信经「审判活人死人」）。",
        },
        "example": "From thence he shall come to judge the quick and the dead.",
    },
    {
        "term": "health",
        "variants": ["saving health"],
        "definition": {
            "en": "Spiritual wholeness, salvation, or soundness of soul.",
            "zh": "灵性的全备、救恩与康健（不仅指身体健康）。",
        },
        "example": "And there is no health in us.",
    },
    {
        "term": "wealth",
        "variants": [],
        "definition": {
            "en": "Well-being, welfare, or prosperity (not merely monetary riches).",
            "zh": "福祉、安康与兴盛（并非仅指金钱财富）。",
        },
        "example": "Grant them wealth and peace.",
    },
    {
        "term": "let",
        "variants": ["letted"],
        "definition": {
            "en": "To hinder, obstruct, or impede (archaic usage).",
            "zh": "阻拦、妨碍（古义，与现代「允许」相反）。",
        },
        "example": "Sore let and hindered in running the race.",
    },
    {
        "term": "indifferently",
        "variants": [],
        "definition": {
            "en": "Impartially, without bias or favoritism.",
            "zh": "不偏不倚、公正无私（非“漠不关心”）。",
        },
        "example": "Truly and indifferently minister justice.",
    },
]

SAMPLE_CALENDAR = {
    "version": "1.0.0",
    "athanasian_feasts": [
        "christmas",
        "epiphany",
        "st_matthias",
        "easter_day",
        "ascension_day",
        "whitsunday",
        "st_john_baptist",
        "st_james",
        "st_bartholomew",
        "st_matthew",
        "st_simon_and_st_jude",
        "st_andrew",
        "trinity_sunday",
    ],
    "holy_days": [
        {
            "id": "st_john_baptist",
            "month": 6,
            "day": 24,
            "name": {"en": "Nativity of St. John Baptist", "zh": "圣约翰洗者诞辰日"},
            "rank": "red_letter",
            "color": "white",
            "has_eve": True,
            "athanasian_creed": True,
            "collect_id": "st_john_baptist",
            "precedence": 60,
            "on_clash": "commemorate",
        },
        {
            "id": "st_simon_and_st_jude",
            "month": 10,
            "day": 28,
            "name": {"en": "St. Simon and St. Jude, Apostles", "zh": "圣西门与圣犹大日"},
            "rank": "red_letter",
            "color": "red",
            "has_eve": True,
            "athanasian_creed": True,
            "collect_id": "st_simon_and_st_jude",
            "precedence": 60,
            "on_clash": "commemorate",
        },
        {
            "id": "christmas",
            "month": 12,
            "day": 25,
            "name": {"en": "Christmas Day", "zh": "圣诞节"},
            "rank": "principal",
            "color": "white",
            "has_eve": True,
            "athanasian_creed": True,
            "collect_id": "christmas",
            "precedence": 100,
            "on_clash": "supersede",
        },
    ],
}

SAMPLE_CIVIL_1662 = {
    "system": "civil_1662",
    "version": "1.0.0-sample",
    "civil_days": {
        "03-29": {
            "morning": {"lesson_1": "Gen 1:1-5", "lesson_2": "John 12:20-36"},
            "evening": {"lesson_1": "Dan 3:24-26", "lesson_2": "John 12:20-36"},
        },
        "10-28": {
            "morning": {"lesson_1": "Wis 1:1-5", "lesson_2": "John 12:20-36"},
            "evening": {"lesson_1": "Sus 1:1-3", "lesson_2": "John 12:20-36"},
        },
    },
    "proper_sundays": {
        "palm_sunday": {
            "morning": {"lesson_1": "Gen 1:1-5"},
            "evening": {"lesson_1": "Dan 3:24-26"},
        },
        "trinity_25": {
            "morning": {"lesson_1": "Gen 1:1-5"},
        },
    },
    "proper_holy_days": {
        "st_simon_and_st_jude": {
            "morning": {"lesson_1": "Wis 1:1-5", "lesson_2": "John 12:20-36"},
            "evening": {"lesson_1": "Sus 1:1-3", "lesson_2": "John 12:20-36"},
        }
    },
}

SAMPLE_LITURGICAL_1961 = {
    "system": "liturgical_1961",
    "version": "1.0.0-sample",
    "years": {
        "year_1": {
            "03-29": {
                "morning": {"lesson_1": "Gen 1:1-5", "lesson_2": "John 12:20-36a"},
                "evening": {"lesson_1": "Dan 3:24-26", "lesson_2": "John 12:20-36a"},
            }
        },
        "year_2": {
            "palm_sunday": {
                "morning": {"lesson_1": "Gen 1:1-5", "lesson_2": "John 12:20-36a"},
                "evening": {"lesson_1": "Dan 3:24-26", "lesson_2": "John 12:20-36a"},
            },
            "10-28": {
                "morning": {"lesson_1": "Wis 1:1-5", "lesson_2": "John 12:20-36a"},
                "evening": {"lesson_1": "Sus 1:1-3", "lesson_2": "John 12:20-36a"},
            },
        },
    },
}

SAMPLE_VERSIFICATION = {
    "version": "1.0.0",
    "notes": "Sample versification map demonstrating Catholic Dan 3 / Sus 1 remaps and John 12:36a half-verse anchors.",
    "translations": {
        "kjv": {
            "half_verses": {
                "John 12:36": {
                    "anchor_substring": "These things spake Jesus"
                }
            }
        },
        "nrsvue": {
            "half_verses": {
                "John 12:36": {
                    "anchor_substring": "After Jesus had said this"
                }
            }
        },
        "rsv2ce": {
            "book_chapter_remaps": [
                {"from_book": "Sus", "from_chapter": 1, "to_book": "Dan", "to_chapter": 13, "verse_offset": 0},
                {"from_book": "Bel", "from_chapter": 1, "to_book": "Dan", "to_chapter": 14, "verse_offset": 0},
                {"from_book": "EpJer", "from_chapter": 1, "to_book": "Bar", "to_chapter": 6, "verse_offset": 0},
            ],
            "verse_ranges": [
                {
                    "book": "Dan",
                    "chapter": 3,
                    "from_start": 24,
                    "from_end": 30,
                    "to_book": "Dan",
                    "to_chapter": 3,
                    "to_start": 91,
                }
            ],
            "half_verses": {
                "John 12:36": {
                    "anchor_substring": "When Jesus had said this"
                }
            },
        },
        "rcuv": {
            "half_verses": {
                "John 12:36": {
                    "anchor_substring": "耶稣说了这话"
                }
            }
        },
        "cuv": {
            "half_verses": {
                "John 12:36": {
                    "anchor_substring": "耶稣说了这话"
                }
            }
        },
    },
}

# Public-domain KJV / CUV & synthetic sample verses covering Sample Days 1 & 2
SAMPLE_BIBLE_VERSES = [
    # --- KJV (has_paragraphs=false, includes_apocrypha=true) ---
    ("kjv", "Gen", 1, 1, False, "In the beginning God created the heaven and the earth."),
    ("kjv", "Gen", 1, 2, False, "And the earth was without form, and void; and darkness was upon the face of the deep."),
    ("kjv", "Gen", 1, 3, False, "And God said, Let there be light: and there was light."),
    ("kjv", "Gen", 1, 4, False, "And God saw the light, that it was good: and God divided the light from the darkness."),
    ("kjv", "Gen", 1, 5, False, "And God called the light Day, and the darkness he called Night."),
    ("kjv", "Dan", 3, 24, False, "Then Nebuchadnezzar the king was astonied, and rose up in haste."),
    ("kjv", "Dan", 3, 25, False, "He answered and said, Lo, I see four men loose, walking in the midst of the fire."),
    ("kjv", "Dan", 3, 26, False, "Then Nebuchadnezzar came near to the mouth of the burning fiery furnace."),
    ("kjv", "John", 12, 20, False, "And there were certain Greeks among them that came up to worship at the feast:"),
    ("kjv", "John", 12, 21, False, "The same came therefore to Philip, and desired him, saying, Sir, we would see Jesus."),
    ("kjv", "John", 12, 35, False, "Then Jesus said unto them, Yet a little while is the light with you. Walk while ye have the light."),
    ("kjv", "John", 12, 36, False, "While ye have light, believe in the light, that ye may be the children of light. These things spake Jesus, and departed, and did hide himself from them."),
    ("kjv", "Wis", 1, 1, False, "Love righteousness, ye that be judges of the earth: think of the Lord with a good heart."),
    ("kjv", "Wis", 1, 2, False, "For he will be found of them that tempt him not; and sheweth himself unto such as do not distrust him."),
    ("kjv", "Wis", 1, 3, False, "For froward thoughts separate from God: and his power, when it is tried, reproveth the unwise."),
    ("kjv", "Wis", 1, 4, False, "For into a malicious soul wisdom shall not enter; nor dwell in the body that is subject unto sin."),
    ("kjv", "Wis", 1, 5, False, "For the holy spirit of discipline will flee deceit, and remove from thoughts that are without understanding."),
    ("kjv", "Sus", 1, 1, False, "There dwelt a man in Babylon, called Joacim:"),
    ("kjv", "Sus", 1, 2, False, "And he took a wife, whose name was Susanna, the daughter of Chelcias, a very fair woman, and one that feared the Lord."),
    ("kjv", "Sus", 1, 3, False, "Her parents also were righteous, and taught their daughter according to the law of Moses."),

    # --- Synthetic NRSVue placeholder (has_paragraphs=true, includes_apocrypha=true) ---
    ("nrsvue", "Gen", 1, 1, True, "[Sample NRSVue slot] In the beginning when God created the heavens and the earth,"),
    ("nrsvue", "Gen", 1, 2, False, "the earth was a formless void and darkness covered the face of the deep."),
    ("nrsvue", "Gen", 1, 3, True, "Then God said, \"Let there be light,\" and there was light."),
    ("nrsvue", "Gen", 1, 4, False, "And God saw that the light was good; and God separated the light from the darkness."),
    ("nrsvue", "Gen", 1, 5, False, "God called the light Day, and the darkness he called Night."),
    ("nrsvue", "Dan", 3, 24, True, "[Sample NRSVue slot] Then King Nebuchadnezzar was astonished and rose up quickly."),
    ("nrsvue", "Dan", 3, 25, False, "He replied, \"But I see four men unbound, walking in the middle of the fire.\""),
    ("nrsvue", "Dan", 3, 26, False, "Nebuchadnezzar then approached the door of the furnace of blazing fire."),
    ("nrsvue", "John", 12, 20, True, "[Sample NRSVue slot] Now among those who went up to worship at the festival were some Greeks."),
    ("nrsvue", "John", 12, 21, False, "They came to Philip and said to him, \"Sir, we wish to see Jesus.\""),
    ("nrsvue", "John", 12, 35, True, "Jesus said to them, \"The light is in you for a little longer. Walk while you have the light.\""),
    ("nrsvue", "John", 12, 36, False, "While you have the light, believe in the light, so that you may become children of light. After Jesus had said this, he departed and hid from them."),
    ("nrsvue", "Wis", 1, 1, True, "[Sample NRSVue Apocrypha] Love righteousness, you rulers of the earth, think of the Lord in goodness."),
    ("nrsvue", "Wis", 1, 2, False, "because he is found by those who do not put him to the test."),
    ("nrsvue", "Wis", 1, 3, False, "For perverse thoughts separate people from God."),
    ("nrsvue", "Wis", 1, 4, False, "Because wisdom will not enter a deceitful soul."),
    ("nrsvue", "Wis", 1, 5, False, "For a holy and disciplined spirit will flee from deceit."),
    ("nrsvue", "Sus", 1, 1, True, "[Sample NRSVue Apocrypha] There was a man living in Babylon whose name was Joakim."),
    ("nrsvue", "Sus", 1, 2, False, "He married the daughter of Hilkiah, named Susanna, a very beautiful woman and one who feared the Lord."),
    ("nrsvue", "Sus", 1, 3, False, "Her parents were righteous, and had trained their daughter according to the law of Moses."),

    # --- Synthetic RSV-2CE placeholder (Catholic versification: Dan 3:91-97 & Dan 13 for Sus 1) ---
    ("rsv2ce", "Gen", 1, 1, True, "[Sample RSV-2CE slot] In the beginning God created the heavens and the earth."),
    ("rsv2ce", "Gen", 1, 2, False, "The earth was without form and void, and darkness was upon the face of the deep."),
    ("rsv2ce", "Gen", 1, 3, True, "And God said, \"Let there be light\"; and there was light."),
    ("rsv2ce", "Gen", 1, 4, False, "And God saw that the light was good; and God separated the light from the darkness."),
    ("rsv2ce", "Gen", 1, 5, False, "God called the light Day, and the darkness he called Night."),
    ("rsv2ce", "Dan", 3, 91, True, "[Sample RSV-2CE Dan 3:91 = Protestant 3:24] Then King Nebuchadnezzar was astonished and rose up in haste."),
    ("rsv2ce", "Dan", 3, 92, False, "[RSV-2CE Dan 3:92] He answered, \"But I see four men loose, walking in the midst of the fire.\""),
    ("rsv2ce", "Dan", 3, 93, False, "[RSV-2CE Dan 3:93] Then Nebuchadnezzar came near to the door of the burning fiery furnace."),
    ("rsv2ce", "John", 12, 20, True, "[Sample RSV-2CE slot] Now among those who went up to worship at the feast were some Greeks."),
    ("rsv2ce", "John", 12, 21, False, "So these came to Philip and said to him, \"Sir, we wish to see Jesus.\""),
    ("rsv2ce", "John", 12, 35, True, "Jesus said to them, \"The light is with you for a little longer. Walk while you have the light.\""),
    ("rsv2ce", "John", 12, 36, False, "While you have the light, believe in the light, that you may become sons of light. When Jesus had said this, he departed and hid himself from them."),
    ("rsv2ce", "Wis", 1, 1, True, "[Sample RSV-2CE Deuterocanon] Love righteousness, you rulers of the earth, think of the Lord with uprightness."),
    ("rsv2ce", "Wis", 1, 2, False, "because he is found by those who do not put him to the test."),
    ("rsv2ce", "Wis", 1, 3, False, "for perverse thoughts separate men from God."),
    ("rsv2ce", "Wis", 1, 4, False, "because wisdom will not enter a deceitful soul."),
    ("rsv2ce", "Wis", 1, 5, False, "For a holy and disciplined spirit will flee from deceit."),
    # Note: Susanna is stored in Dan chapter 13 in rsv2ce!
    ("rsv2ce", "Dan", 13, 1, True, "[Sample RSV-2CE Dan 13:1 = Sus 1:1] There was a man living in Babylon whose name was Joakim."),
    ("rsv2ce", "Dan", 13, 2, False, "And he took a wife named Susanna, the daughter of Hilkiah, a very beautiful woman and one who feared the Lord."),
    ("rsv2ce", "Dan", 13, 3, False, "Her parents were righteous, and had taught their daughter according to the law of Moses."),

    # --- Synthetic RCUV placeholder (has_paragraphs=true, includes_apocrypha=true) ---
    ("rcuv", "Gen", 1, 1, True, "【示例 RCUV 槽位】起初，上帝创造天地。"),
    ("rcuv", "Gen", 1, 2, False, "地是空虚混沌，深渊上面一片黑暗；上帝的灵运行在水面上。"),
    ("rcuv", "Gen", 1, 3, True, "上帝说：“要有光”，就有了光。"),
    ("rcuv", "Gen", 1, 4, False, "上帝看光是好的，就把光暗分开了。"),
    ("rcuv", "Gen", 1, 5, False, "上帝称光为昼，称暗为夜。"),
    ("rcuv", "Dan", 3, 24, True, "【示例 RCUV】那时，尼布甲尼撒王惊奇，急忙起来。"),
    ("rcuv", "Dan", 3, 25, False, "王说：“看哪，我见有四个人，并没有捆绑，在火中游行。”"),
    ("rcuv", "Dan", 3, 26, False, "于是，尼布甲尼撒走近烈火窑门。"),
    ("rcuv", "John", 12, 20, True, "【示例 RCUV】那时，上来过节礼拜的人中，有几个希腊人。"),
    ("rcuv", "John", 12, 21, False, "他们来见腓力，求他说：“先生，我们愿意见耶稣。”"),
    ("rcuv", "John", 12, 35, True, "耶稣对他们说：“光在你们中间还有不多的时候，应当趁着有光行走。”"),
    ("rcuv", "John", 12, 36, False, "你们应当趁着有光，信从这光，使你们成为光明之子。耶稣说了这话，就离开他们隐藏了。"),
    ("rcuv", "Wis", 1, 1, True, "【示例次经槽位】地上作审判官的啊，要喜爱公义；当存善心思想主。"),
    ("rcuv", "Wis", 1, 2, False, "因为不试探他的人，必寻见他；不疑惑他的人，主必向他们显现。"),
    ("rcuv", "Wis", 1, 3, False, "乖僻的意念使人与上帝隔绝；他的大能显明时，必责备愚昧人。"),
    ("rcuv", "Wis", 1, 4, False, "智慧必不进入怀恶的灵魂，也不住在屈服于罪恶的身体中。"),
    ("rcuv", "Wis", 1, 5, False, "施训诲的圣灵必逃避诡诈，远离无知的意念。"),
    ("rcuv", "Sus", 1, 1, True, "【示例次经槽位】从前巴比伦住着一个人，名叫约雅敬。"),
    ("rcuv", "Sus", 1, 2, False, "他娶了一位妻子，名叫苏撒拿，是希勒家的女儿，容貌极美，且敬畏主。"),
    ("rcuv", "Sus", 1, 3, False, "她的父母也是义人，照摩西律法教导女儿。"),

    # --- Public-domain CUV 1919 (has_paragraphs=false, includes_apocrypha=false -> falls back to rcuv) ---
    ("cuv", "Gen", 1, 1, False, "起初，上帝创造天地。"),
    ("cuv", "Gen", 1, 2, False, "地是空虚混沌，渊面黑暗；上帝的灵运行在水面上。"),
    ("cuv", "Gen", 1, 3, False, "上帝说：“要有光”，就有了光。"),
    ("cuv", "Gen", 1, 4, False, "上帝看光是好的，就把光暗分开了。"),
    ("cuv", "Gen", 1, 5, False, "上帝称光为“昼”，称暗为“夜”。"),
    ("cuv", "Dan", 3, 24, False, "那时，尼布甲尼撒王惊奇，急忙起来，对谋士说：“我们捆起来扔在火里的不是三个人吗？”"),
    ("cuv", "Dan", 3, 25, False, "王说：“看哪，我见有四个人，并没有捆绑，在火中游行，也没有受伤。”"),
    ("cuv", "Dan", 3, 26, False, "于是，尼布甲尼撒近前来，到烈火窑门。"),
    ("cuv", "John", 12, 20, False, "那时，上来过节礼拜的人中，有几个希腊人。"),
    ("cuv", "John", 12, 21, False, "他们来见加利利伯赛大的腓力，求他说：“先生，我们愿意见耶稣。”"),
    ("cuv", "John", 12, 35, False, "耶稣对他们说：“光在你们中间还有不多的时候，应当趁着有光行走，免得黑暗临到你们。”"),
    ("cuv", "John", 12, 36, False, "你们应当趁着有光，信从这光，使你们成为光明之子。耶稣说了这话，就离开他们隐藏了。"),
]


def generate(out_dir: Path) -> None:
    (out_dir / "liturgy").mkdir(parents=True, exist_ok=True)
    (out_dir / "lectionary").mkdir(parents=True, exist_ok=True)
    (out_dir / "bibles").mkdir(parents=True, exist_ok=True)

    (out_dir / "liturgy/office_flow.json").write_text(
        json.dumps(OFFICE_FLOW, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (out_dir / "liturgy/prayers.json").write_text(
        json.dumps(SAMPLE_PRAYERS, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (out_dir / "liturgy/collects.json").write_text(
        json.dumps(SAMPLE_COLLECTS, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (out_dir / "liturgy/psalter.json").write_text(
        json.dumps(SAMPLE_PSALTER, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (out_dir / "liturgy/glossary.json").write_text(
        json.dumps(SAMPLE_GLOSSARY, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (out_dir / "liturgy/1662_calendar.json").write_text(
        json.dumps(SAMPLE_CALENDAR, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (out_dir / "lectionary/civil_1662.json").write_text(
        json.dumps(SAMPLE_CIVIL_1662, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (out_dir / "lectionary/liturgical_1961.json").write_text(
        json.dumps(SAMPLE_LITURGICAL_1961, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (out_dir / "versification.json").write_text(
        json.dumps(SAMPLE_VERSIFICATION, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    # Write JSONL files per translation
    by_trans: dict[str, list[str]] = {}
    for t_id, book, ch, v, p, text in SAMPLE_BIBLE_VERSES:
        rec = {"translation": t_id, "book": book, "chapter": ch, "verse": v, "p": p, "text": text}
        by_trans.setdefault(t_id, []).append(json.dumps(rec, ensure_ascii=False))

    for t_id, lines in by_trans.items():
        (out_dir / "bibles" / f"{t_id}.bible.jsonl").write_text(
            "\n".join(lines) + "\n", encoding="utf-8"
        )

    manifest_seed = {
        "spec_version": "1.0.0",
        "pack_version": "sample-phase1-2026",
        "min_app_version": "0.1.0",
        "created_at": "2026-12-15T00:00:00Z",
        "description": "Phase 1 public-domain / synthetic sample fixture for vertical slice testing (NO copyrighted text).",
        "is_sample": True,
        "translations": [
            {
                "id": "kjv",
                "name": "King James Version (Sample)",
                "short_name": "KJV",
                "lang": "en",
                "has_paragraphs": False,
                "includes_apocrypha": True,
                "apocrypha_fallback_id": None,
                "apocrypha_fallback_label": None,
            },
            {
                "id": "nrsvue",
                "name": "NRSVue (Sample Slot)",
                "short_name": "NRSVue",
                "lang": "en",
                "has_paragraphs": True,
                "includes_apocrypha": True,
                "apocrypha_fallback_id": None,
                "apocrypha_fallback_label": None,
            },
            {
                "id": "rsv2ce",
                "name": "RSV-2CE (Sample Slot)",
                "short_name": "RSV-2CE",
                "lang": "en",
                "has_paragraphs": True,
                "includes_apocrypha": True,
                "apocrypha_fallback_id": None,
                "apocrypha_fallback_label": None,
            },
            {
                "id": "rcuv",
                "name": "和合本修订版（示例槽位）",
                "short_name": "RCUV",
                "lang": "zh",
                "has_paragraphs": True,
                "includes_apocrypha": True,
                "apocrypha_fallback_id": None,
                "apocrypha_fallback_label": None,
            },
            {
                "id": "cuv",
                "name": "和合本（1919 公版示例）",
                "short_name": "CUV",
                "lang": "zh",
                "has_paragraphs": False,
                "includes_apocrypha": False,
                "apocrypha_fallback_id": "rcuv",
                "apocrypha_fallback_label": "[次经：和合本修订版]",
            },
        ],
        "liturgy_editions": {
            "en": "Public-Domain 1662 BCP Sample Fixture",
            "zh": "公版古典示例槽位（正式包替换为香港圣公会《黑皮公祷书》）",
            "compline_en": "1928 Proposed BCP Compline (Sample)",
            "compline_zh": "黑皮公祷书寝前礼文（示例槽位）",
            "psalter_pointing": "IVP Pointing Syntax Fixture (| || • * § 3)",
        },
        "files": {},
    }
    (out_dir / "manifest.json").write_text(
        json.dumps(manifest_seed, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"[OK] Generated Phase 1 sample fixture in {out_dir}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate Phase 1 non-copyrighted sample datapack fixture")
    parser.add_argument(
        "--out",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "my-local-datapack" / "normalized",
    )
    args = parser.parse_args()
    generate(args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
