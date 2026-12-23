import { useState, useMemo } from 'react'
import {
  ChevronDownIcon,
  SearchIcon,
  CloseIcon,
  ClockIcon,
} from '../components/Icons'
import { useLanguage } from '../context/useLanguage'

interface FaqItemData {
  category: 'general' | 'consults' | 'rx' | 'privacy' | 'billing'
  question: string
  questionBn: string
  answer: string
  answerBn: string
}

const FAQ_DATABASE: FaqItemData[] = [
  {
    category: 'general',
    question: 'What conditions can MeetDoc doctors treat?',
    questionBn: 'মিটডকের চিকিৎসকরা কী ধরনের রোগের চিকিৎসা দেন?',
    answer:
      'Common non-emergency illnesses, skin issues, allergies, mental health, and routine chronic follow-ups.',
    answerBn:
      'সাধারণ অ-জরুরি অসুস্থতা, ত্বকের সমস্যা, অ্যালার্জি, মানসিক স্বাস্থ্য এবং নিয়মিত ফলো-আপ পরামর্শ।',
  },
  {
    category: 'general',
    question: 'How fast can I consult a doctor?',
    questionBn: 'কত দ্রুত ডাক্তারের সাথে পরামর্শ করা যায়?',
    answer:
      'On-demand visits connect in under 15 minutes 24/7, or you can book a scheduled slot.',
    answerBn:
      'অন-ডিমান্ড পরামর্শে ১৫ মিনিটেরও কম সময়ে যুক্ত হওয়া যায়, অথবা অগ্রিম সময় বুক করা যায়।',
  },
  {
    category: 'consults',
    question: 'Which devices support video consultations?',
    questionBn: 'কোন ডিভাইসে ভিডিও পরামর্শ নেওয়া যায়?',
    answer:
      'Any modern phone, tablet, or browser works directly with no extra plugins required.',
    answerBn:
      'যেকোনো আধুনিক ফোন, ট্যাবলেট বা ব্রাউজার থেকে অতিরিক্ত প্লাগইন ছাড়াই কল করা যায়।',
  },
  {
    category: 'consults',
    question: 'Can I receive a medical certificate?',
    questionBn: 'আমি কি মেডিকেল সার্টিফিকেট পেতে পারি?',
    answer:
      'Yes, doctors can issue digitally signed medical notes directly inside your portal when appropriate.',
    answerBn:
      'হ্যাঁ, প্রয়োজনে চিকিৎসক আপনার পোর্টালে ডিজিটাল মেডিকেল সার্টিফিকেট প্রদান করবেন।',
  },
  {
    category: 'rx',
    question: 'Do doctors issue digital prescriptions?',
    questionBn: 'চিকিৎসকরা কি ডিজিটাল প্রেসক্রিপশন দেন?',
    answer:
      'Yes, verified doctors provide instant digital e-prescriptions after your consultation when medically indicated.',
    answerBn:
      'হ্যাঁ, পরামর্শ শেষে চিকিৎসক প্রযোজ্য ক্ষেত্রে সরাসরি ডিজিটাল ই-প্রেসক্রিপশন প্রদান করেন।',
  },
  {
    category: 'rx',
    question: 'Where are my prescriptions stored?',
    questionBn: 'আমার প্রেসক্রিপশন কোথায় সংরক্ষিত থাকে?',
    answer:
      'All e-prescriptions and visit summaries are saved securely in your encrypted Medical Records vault.',
    answerBn:
      'সকল ই-প্রেসক্রিপশন ও পরামর্শের সারাংশ আপনার সুরক্ষিত মেডিকেল রেকর্ডস ভল্টে সংরক্ষিত থাকে।',
  },
  {
    category: 'privacy',
    question: 'Is my health data private and secure?',
    questionBn: 'আমার স্বাস্থ্য তথ্য কি নিরাপদ ও গোপনীয়?',
    answer:
      'Yes, consultations and medical records use encrypted connections and strict access controls.',
    answerBn:
      'হ্যাঁ, আপনার সকল কল ও স্বাস্থ্য রেকর্ড এনক্রিপ্টেড এবং কঠোর গোপনীয়তার সাথে সুরক্ষিত।',
  },
  {
    category: 'billing',
    question: 'How do consultation payments work?',
    questionBn: 'কনসালটেশনের ফি কীভাবে পরিশোধ করতে হয়?',
    answer:
      'Transparent upfront fees are paid cleanly via supported cards or mobile wallets during booking.',
    answerBn:
      'বুকিংয়ের সময় নির্ধারিত ফি কার্ড বা অনুমোদিত মোবাইল ওয়ালেটের মাধ্যমে পরিশোধ করা যায়।',
  },
  {
    category: 'billing',
    question: 'What is the cancellation and refund policy?',
    questionBn: 'অ্যাপয়েন্টমেন্ট বাতিল ও রিফান্ড নীতিমালা কী?',
    answer:
      'You can cancel or reschedule up to 24 hours before your slot, with automatic refunds if a clinician cancels.',
    answerBn:
      'সময়ের ২৪ ঘণ্টা আগে পর্যন্ত বাতিল বা পুনর্নির্ধারণ করা যায় এবং ডাক্তার অনুপস্থিত থাকলে সম্পূর্ণ রিফান্ড দেওয়া হয়।',
  },
]

export const FaqPage = () => {
  const { language } = useLanguage()
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [openIndices, setOpenIndices] = useState<number[]>([0])

  const toggleAccordion = (idx: number) => {
    setOpenIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    )
  }

  const filteredFaqs = useMemo(() => {
    return FAQ_DATABASE.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false
      }

      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase()
        const qText = (language === 'bn' ? item.questionBn : item.question).toLowerCase()
        const aText = (language === 'bn' ? item.answerBn : item.answer).toLowerCase()
        if (!qText.includes(query) && !aText.includes(query)) {
          return false
        }
      }

      return true
    })
  }, [selectedCategory, searchTerm, language])

  const categories = [
    { id: 'all', en: 'All', bn: 'সব' },
    { id: 'general', en: 'General', bn: 'সাধারণ' },
    { id: 'consults', en: 'Consultations', bn: 'পরামর্শ' },
    { id: 'rx', en: 'Prescriptions', bn: 'প্রেসক্রিপশন' },
    { id: 'privacy', en: 'Privacy', bn: 'গোপনীয়তা' },
    { id: 'billing', en: 'Billing', bn: 'পেমেন্ট' },
  ]

  return (
    <div className="faq-page-view">
      <section className="faq-page-hero">
        <div className="container">
          <div className="faq-page-hero-content text-center">
            <h1 className="section-heading">
              {language === 'bn' ? 'সাধারণ জিজ্ঞাসা' : 'FAQ'}
            </h1>
            <p className="section-subheading">
              {language === 'bn'
                ? 'মিটডক সম্পর্কিত সাধারণ প্রশ্নোত্তর।'
                : 'Quick answers about MeetDoc.'}
            </p>

            <div className="faq-search-wrapper">
              <div className="input-with-icon flex-grow">
                <SearchIcon size={18} className="input-icon" />
                <input
                  type="text"
                  className="search-input"
                  placeholder={language === 'bn' ? 'প্রশ্ন খুঁজুন...' : 'Search questions...'}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  aria-label="Search FAQ"
                />
                {searchTerm && (
                  <button
                    type="button"
                    className="input-clear-btn"
                    onClick={() => setSearchTerm('')}
                    aria-label="Clear search"
                  >
                    <CloseIcon size={16} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="faq-page-main">
        <div className="container faq-container">
          <div className="faq-category-pills">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`cat-pill ${selectedCategory === cat.id ? 'active' : ''}`}
                onClick={() => setSelectedCategory(cat.id)}
              >
                {language === 'bn' ? cat.bn : cat.en}
              </button>
            ))}
          </div>

          {filteredFaqs.length > 0 ? (
            <div className="faq-accordion-list">
              {filteredFaqs.map((faq, idx) => {
                const isOpen = openIndices.includes(idx)
                const questionText = language === 'bn' ? faq.questionBn : faq.question
                const answerText = language === 'bn' ? faq.answerBn : faq.answer

                return (
                  <div key={faq.question} className={`faq-item ${isOpen ? 'open' : ''}`}>
                    <button
                      type="button"
                      className="faq-question"
                      onClick={() => toggleAccordion(idx)}
                      aria-expanded={isOpen}
                    >
                      <span className="faq-question-text">{questionText}</span>
                      <span className={`faq-icon ${isOpen ? 'rotate' : ''}`}>
                        <ChevronDownIcon size={20} />
                      </span>
                    </button>
                    {isOpen && (
                      <div className="faq-answer">
                        <p>{answerText}</p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="empty-results-box">
              <ClockIcon size={26} className="text-teal" />
              <p className="empty-desc">
                {language === 'bn' ? 'কোনো প্রশ্ন পাওয়া যায়নি।' : 'No matching questions found.'}
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSearchTerm('')
                  setSelectedCategory('all')
                }}
              >
                {language === 'bn' ? 'রিসেট করুন' : 'Reset'}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
