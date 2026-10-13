import { useState, useMemo, useEffect } from 'react'
import { Search, ChevronRight, Sparkles, Activity } from 'lucide-react'
import { SYMPTOM_DEFINITIONS, SYMPTOM_CATEGORIES } from '../../data/symptomDefinitions.js'

export default function SymptomSelector({
  onSelectSymptom,
  selectedSymptomId,
  initialCustomText = '',
  initialCustomSelected = false,
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [customSymptomText, setCustomSymptomText] = useState(initialCustomText || '')
  const [isCustomSelected, setIsCustomSelected] = useState(
    initialCustomSelected || selectedSymptomId === 'something_else'
  )

  useEffect(() => {
    if (initialCustomText !== undefined && initialCustomText !== '') {
      setCustomSymptomText(initialCustomText)
    }
    if (initialCustomSelected || selectedSymptomId === 'something_else') {
      setIsCustomSelected(true)
    }
  }, [initialCustomText, initialCustomSelected, selectedSymptomId])

  const standardSymptoms = useMemo(() => {
    return SYMPTOM_DEFINITIONS.filter((s) => s.id !== 'something_else')
  }, [])

  const filteredSymptoms = useMemo(() => {
    return standardSymptoms.filter((symptom) => {
      const matchesCategory =
        selectedCategory === 'All' || symptom.category === selectedCategory
      const query = searchQuery.trim().toLowerCase()
      const matchesSearch =
        !query ||
        symptom.name.toLowerCase().includes(query) ||
        symptom.description.toLowerCase().includes(query)
      return matchesCategory && matchesSearch
    })
  }, [standardSymptoms, selectedCategory, searchQuery])

  function handleStandardSelect(symptom) {
    setIsCustomSelected(false)
    onSelectSymptom(symptom.id, symptom.name)
  }

  function handleCardClick() {
    setIsCustomSelected(true)
  }

  function handleCustomSubmit() {
    setIsCustomSelected(true)
    const trimmed = customSymptomText.trim()
    if (trimmed.length > 0) {
      onSelectSymptom('something_else', trimmed)
    }
  }

  function handleCustomTextChange(e) {
    const text = e.target.value
    setCustomSymptomText(text)
    setIsCustomSelected(true)
  }

  return (
    <div className="symptom-selector-container">
      <div className="symptom-selector-header">
        <h2 className="symptom-step-title">How are you feeling?</h2>
        <p className="symptom-step-subtitle">
          Choose the symptom that best describes what you're experiencing.
        </p>
      </div>

      {/* Search Input */}
      <div className="symptom-search-wrap">
        <Search size={18} className="symptom-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="symptom-search-input"
          placeholder="Search symptoms (e.g. Leg pain, Fever, Weakness)..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search symptoms"
        />
        {searchQuery && (
          <button
            type="button"
            className="symptom-search-clear"
            onClick={() => setSearchQuery('')}
            aria-label="Clear search"
          >
            ×
          </button>
        )}
      </div>

      {/* Category Pills */}
      <div className="symptom-category-pills" role="tablist" aria-label="Symptom categories">
        {SYMPTOM_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={selectedCategory === cat}
            className={`symptom-category-pill ${selectedCategory === cat ? 'active' : ''}`}
            onClick={() => setSelectedCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Symptoms Grid */}
      <div className="symptom-cards-grid" role="list">
        {filteredSymptoms.map((symptom) => {
          const isSelected = selectedSymptomId === symptom.id && !isCustomSelected
          return (
            <button
              key={symptom.id}
              type="button"
              role="listitem"
              className={`symptom-select-card ${isSelected ? 'selected' : ''}`}
              onClick={() => handleStandardSelect(symptom)}
            >
              <div className="symptom-card-info">
                <span className="symptom-card-name">{symptom.name}</span>
                <span className="symptom-card-desc">{symptom.description}</span>
              </div>
              <ChevronRight size={18} className="symptom-card-arrow" />
            </button>
          )
        })}

        {filteredSymptoms.length === 0 && (
          <div className="symptom-no-match">
            <p>No predefined symptom matched "{searchQuery}".</p>
            <p className="symptom-no-match-hint">
              You can describe what you're feeling using "Something else" below.
            </p>
          </div>
        )}
      </div>

      {/* "Something Else" Section */}
      <div className="symptom-custom-wrapper">
        <div
          className={`symptom-custom-card ${isCustomSelected ? 'selected' : ''}`}
          onClick={handleCardClick}
        >
          <div className="symptom-custom-header">
            <div className="symptom-custom-title-row">
              <Sparkles size={18} className="symptom-custom-icon" />
              <span className="symptom-card-name">Something else</span>
            </div>
            <span className="symptom-custom-badge">Custom symptom</span>
          </div>
          <p className="symptom-card-desc" style={{ marginBottom: '0.75rem' }}>
            If your symptom is not listed above, describe it here in your own words.
          </p>

          <div
            className="symptom-custom-input-group"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="text"
              className="symptom-custom-text-input"
              placeholder="e.g. Throbbing toe pain, sudden shivering, blurred peripheral vision..."
              value={customSymptomText}
              onChange={handleCustomTextChange}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && customSymptomText.trim()) {
                  e.preventDefault()
                  handleCustomSubmit()
                }
              }}
              onFocus={() => setIsCustomSelected(true)}
              aria-label="Describe custom symptom"
            />
            {isCustomSelected && customSymptomText.trim() && (
              <button
                type="button"
                className="btn btn-primary symptom-custom-submit-btn"
                onClick={handleCustomSubmit}
              >
                Continue
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
