/**
 * Pulse Form Management
 * @module pulse-js-framework/runtime/form
 *
 * Reactive form handling with validation, error management,
 * and touched state tracking.
 */

import { pulse, effect, computed, batch, onCleanup } from './pulse.js';

/**
 * @typedef {Object} FieldState
 * @property {any} value - Current field value
 * @property {string|null} error - Validation error message
 * @property {boolean} touched - Whether field has been interacted with
 * @property {boolean} dirty - Whether field value differs from initial
 * @property {boolean} valid - Whether field passes validation
 */

/**
 * @typedef {Object} ValidationRule
 * @property {function(any, Object): boolean|string} validate - Validation function
 * @property {string} [message] - Default error message
 */

/**
 * Check if a validator is async
 * @param {ValidationRule} rule - Validation rule
 * @returns {boolean}
 */
function isAsyncValidator(rule) {
  return rule.async === true;
}

/**
 * Check if localStorage is available (SSR-safe)
 * @returns {boolean}
 */
const len = (value) => (Array.isArray(value) ? value : String(value)).length;
const unit = (value) => (Array.isArray(value) ? 'items' : 'characters');

/**
 * Structural equality for field values (arrays, plain objects, Dates), so a
 * field holding a copy of its initial array or object is not reported dirty.
 */
function sameValue(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const proto = Object.getPrototypeOf(a);
  if (proto !== Object.getPrototypeOf(b) || (proto !== Array.prototype && proto !== Object.prototype && proto !== null)) {
    return false;
  }
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(k => Object.hasOwn(b, k) && sameValue(a[k], b[k]));
}

/**
 * Read the value carried by an input event, or return a plain value as is.
 */
function eventValue(eventOrValue) {
  const target = eventOrValue?.target;
  if (!target) return eventOrValue;
  if (target.type === 'checkbox') return target.checked;
  if (target.type === 'select-multiple' && target.options) {
    return Array.from(target.options).filter(o => o.selected).map(o => o.value);
  }
  return target.value;
}

/**
 * Validation engine shared by useForm fields and useField.
 *
 * - Sync rules run first; a sync failure cancels any async run in flight, so
 *   a late async result can never overwrite it.
 * - Async rules are debounced. A newer run supersedes older ones, and an older
 *   run's promise settles with the newer run's result (it never hangs).
 * - cancel() stops everything and settles pending promises.
 *
 * @private
 */
function createValidation(value, error, validating, rules, getAllValues) {
  const syncRules = rules.filter(r => !isAsyncValidator(r));
  const asyncRules = rules.filter(isAsyncValidator);
  let version = 0;
  let pending = null;
  const timers = new Map();

  const fail = (result, rule) => {
    error.set(typeof result === 'string' ? result : rule?.message || 'Invalid');
    return false;
  };

  const clearTimers = () => {
    for (const t of timers.values()) {
      clearTimeout(t.id);
      t.resolve();
    }
    timers.clear();
  };

  const cancel = () => {
    version++;
    pending = null;
    clearTimers();
    validating.set(false);
  };

  // `all` overrides the values passed to validators (useField(...).validate(values))
  const validateSync = (all = getAllValues()) => {
    const current = value.peek();
    for (const rule of syncRules) {
      let result;
      try {
        result = rule.validate(current, all);
      } catch (err) {
        result = err?.message || 'Validation failed';
      }
      if (result !== true) {
        cancel();
        return fail(result, rule);
      }
    }
    if (asyncRules.length === 0) error.set(null);
    return true;
  };

  const run = async (v, all = getAllValues()) => {
    if (!validateSync(all)) return false;
    if (asyncRules.length === 0) return true;

    const current = value.peek();
    validating.set(true);
    try {
      for (const rule of asyncRules) {
        const previous = timers.get(rule);
        if (previous) {
          clearTimeout(previous.id);
          previous.resolve();
        }
        await new Promise((resolve) => {
          timers.set(rule, { id: setTimeout(resolve, rule.debounce ?? 300), resolve });
        });
        if (v !== version) return null;
        timers.delete(rule);

        const result = await rule.validate(current, all);
        if (v !== version) return null;
        if (result !== true) {
          validating.set(false);
          return fail(result, rule);
        }
      }
      error.set(null);
      validating.set(false);
      return true;
    } catch (err) {
      if (v !== version) return null;
      validating.set(false);
      return fail(err?.message || 'Validation failed');
    }
  };

  const validate = (all) => {
    const p = run(++version, all).then(r => (r === null && pending && pending !== p ? pending : r));
    pending = p;
    return p;
  };

  return { validate, validateSync, cancel };
}

function isLocalStorageAvailable() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    // localStorage may throw in private browsing or restricted environments
    return false;
  }
}

/**
 * Built-in validation rules
 */
export const validators = {
  /**
   * Required field validation
   * @param {string} [message='This field is required']
   */
  required: (message = 'This field is required') => ({
    validate: (value) => {
      if (value === null || value === undefined || value === '') return message;
      if (Array.isArray(value) && value.length === 0) return message;
      return true;
    }
  }),

  /**
   * Minimum length validation
   * @param {number} length - Minimum length
   * @param {string} [message] - Error message
   */
  minLength: (length, message) => ({
    validate: (value) => {
      if (!value) return true; // Let required handle empty
      if (len(value) < length) {
        return message || `Must be at least ${length} ${unit(value)}`;
      }
      return true;
    }
  }),

  /**
   * Maximum length validation
   * @param {number} length - Maximum length
   * @param {string} [message] - Error message
   */
  maxLength: (length, message) => ({
    validate: (value) => {
      if (!value) return true;
      if (len(value) > length) {
        return message || `Must be at most ${length} ${unit(value)}`;
      }
      return true;
    }
  }),

  /**
   * Email format validation
   * @param {string} [message='Invalid email address']
   */
  email: (message = 'Invalid email address') => ({
    validate: (value) => {
      if (!value) return true;
      // Anchored with atomic-style matching: limit local part and domain to avoid ReDoS
      const emailRegex = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{1,63}$/;
      return emailRegex.test(value) || message;
    }
  }),

  /**
   * URL format validation
   * @param {string} [message='Invalid URL']
   */
  url: (message = 'Invalid URL') => ({
    validate: (value) => {
      if (!value) return true;
      try {
        new URL(value);
        return true;
      } catch {
        // URL constructor throws on invalid URLs — treat as validation failure
        return message;
      }
    }
  }),

  /**
   * Pattern (regex) validation
   * @param {RegExp} pattern - Regex pattern
   * @param {string} [message='Invalid format']
   */
  pattern: (pattern, message = 'Invalid format') => ({
    validate: (value) => {
      if (!value) return true;
      // A /g or /y regex keeps lastIndex between calls: reset it
      pattern.lastIndex = 0;
      return pattern.test(String(value)) || message;
    }
  }),

  /**
   * Minimum value validation (for numbers)
   * @param {number} min - Minimum value
   * @param {string} [message] - Error message
   */
  min: (min, message) => ({
    validate: (value) => {
      if (value === null || value === undefined || value === '') return true;
      const num = Number(value);
      if (isNaN(num) || num < min) {
        return message || `Must be at least ${min}`;
      }
      return true;
    }
  }),

  /**
   * Maximum value validation (for numbers)
   * @param {number} max - Maximum value
   * @param {string} [message] - Error message
   */
  max: (max, message) => ({
    validate: (value) => {
      if (value === null || value === undefined || value === '') return true;
      const num = Number(value);
      if (isNaN(num) || num > max) {
        return message || `Must be at most ${max}`;
      }
      return true;
    }
  }),

  /**
   * Custom validation function
   * @param {function(any, Object): boolean|string} fn - Validation function
   */
  custom: (fn) => ({
    validate: fn
  }),

  /**
   * Match another field value
   * @param {string} fieldName - Name of field to match
   * @param {string} [message] - Error message
   */
  matches: (fieldName, message) => ({
    validate: (value, allValues) => {
      if (value !== allValues[fieldName]) {
        return message || `Must match ${fieldName}`;
      }
      return true;
    }
  }),

  // ============================================================================
  // Conditional Validators (#30)
  // ============================================================================

  /**
   * Conditional validation - run rules only when condition is met
   * @param {function(any, Object): boolean} condition - Condition function (value, allValues) => boolean
   * @param {ValidationRule[]} rules - Validation rules to apply when condition is true
   * @returns {ValidationRule}
   *
   * @example
   * // Only validate shipping address when "different shipping" is checked
   * validators.when(
   *   (value, allValues) => allValues.differentShipping,
   *   [validators.required(), validators.minLength(5)]
   * )
   */
  when: (condition, rules) => {
    const hasAsync = rules.some(r => isAsyncValidator(r));
    const firstAsyncRule = rules.find(r => isAsyncValidator(r));

    const rule = {
      validate: hasAsync
        ? async (value, allValues) => {
            if (!condition(value, allValues)) return true;
            for (const r of rules) {
              const result = isAsyncValidator(r)
                ? await r.validate(value, allValues)
                : r.validate(value, allValues);
              if (result !== true) return result;
            }
            return true;
          }
        : (value, allValues) => {
            if (!condition(value, allValues)) return true;
            for (const r of rules) {
              const result = r.validate(value, allValues);
              if (result !== true) return result;
            }
            return true;
          }
    };

    if (hasAsync) {
      rule.async = true;
      rule.debounce = firstAsyncRule.debounce ?? 300;
    }

    return rule;
  },

  /**
   * Inverse conditional validation - run rules unless condition is met
   * @param {function(any, Object): boolean} condition - Condition function (value, allValues) => boolean
   * @param {ValidationRule[]} rules - Validation rules to apply when condition is false
   * @returns {ValidationRule}
   *
   * @example
   * // Skip email validation when field is empty
   * validators.unless(
   *   (value) => !value,
   *   [validators.email()]
   * )
   */
  unless: (condition, rules) => {
    return validators.when((value, allValues) => !condition(value, allValues), rules);
  },

  // ============================================================================
  // Async Validators
  // ============================================================================

  /**
   * Async custom validation function
   * @param {function(any, Object): Promise<boolean|string>} fn - Async validation function
   * @param {Object} [options] - Options
   * @param {number} [options.debounce=300] - Debounce delay in ms
   *
   * @example
   * validators.asyncCustom(async (value) => {
   *   const exists = await checkUsername(value);
   *   return exists ? 'Username already taken' : true;
   * })
   */
  asyncCustom: (fn, options = {}) => ({
    async: true,
    debounce: options.debounce ?? 300,
    validate: fn
  }),

  /**
   * Async email validation (check availability via API)
   * @param {function(string): Promise<boolean>} checkFn - Returns true if email is available
   * @param {string} [message='Email is already taken']
   * @param {Object} [options] - Options
   * @param {number} [options.debounce=300] - Debounce delay in ms
   *
   * @example
   * validators.asyncEmail(
   *   async (email) => {
   *     const res = await fetch(`/api/check-email?email=${email}`);
   *     const { available } = await res.json();
   *     return available;
   *   },
   *   'This email is already registered'
   * )
   */
  asyncEmail: (checkFn, message = 'Email is already taken', options = {}) => ({
    async: true,
    debounce: options.debounce ?? 300,
    validate: async (value, allValues) => {
      if (!value) return true;
      // First check format synchronously (length-bounded to prevent ReDoS)
      const emailRegex = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{1,63}$/;
      if (!emailRegex.test(value)) {
        return 'Invalid email address';
      }
      // Then check availability
      const available = await checkFn(value, allValues);
      return available ? true : message;
    }
  }),

  /**
   * Async unique validation (check uniqueness via API)
   * @param {function(any, Object): Promise<boolean>} checkFn - Returns true if value is unique
   * @param {string} [message='This value is already taken']
   * @param {Object} [options] - Options
   * @param {number} [options.debounce=300] - Debounce delay in ms
   *
   * @example
   * validators.asyncUnique(
   *   async (username) => {
   *     const res = await fetch(`/api/check-username?q=${username}`);
   *     return (await res.json()).available;
   *   },
   *   'Username is already taken'
   * )
   */
  asyncUnique: (checkFn, message = 'This value is already taken', options = {}) => ({
    async: true,
    debounce: options.debounce ?? 300,
    validate: async (value, allValues) => {
      if (!value) return true;
      const unique = await checkFn(value, allValues);
      return unique ? true : message;
    }
  }),

  /**
   * Async server-side validation
   * @param {function(any, Object): Promise<string|null>} validateFn - Returns error message or null
   * @param {Object} [options] - Options
   * @param {number} [options.debounce=300] - Debounce delay in ms
   *
   * @example
   * validators.asyncServer(async (value) => {
   *   const res = await fetch('/api/validate', {
   *     method: 'POST',
   *     body: JSON.stringify({ value })
   *   });
   *   const { error } = await res.json();
   *   return error; // null if valid, error message if invalid
   * })
   */
  asyncServer: (validateFn, options = {}) => ({
    async: true,
    debounce: options.debounce ?? 300,
    validate: async (value, allValues) => {
      const error = await validateFn(value, allValues);
      return error == null || error === true ? true : error;
    }
  })
};

/**
 * @typedef {Object} FormOptions
 * @property {boolean} [validateOnChange=true] - Validate on value change
 * @property {boolean} [validateOnBlur=true] - Validate on blur
 * @property {boolean} [validateOnSubmit=true] - Validate on submit
 * @property {function(Object): void} [onSubmit] - Submit handler
 * @property {function(Object): void} [onError] - Error handler
 * @property {'onChange'|'onBlur'|'onSubmit'} [mode='onChange'] - Validation mode
 * @property {function(Object): Object} [validate] - Form-level validation function
 * @property {boolean} [persist=false] - Enable draft persistence to localStorage
 * @property {string} [persistKey='pulse-form-draft'] - localStorage key for drafts
 * @property {number} [persistDebounce=300] - Debounce delay for saving drafts (ms)
 * @property {string[]} [persistExclude=[]] - Field names to exclude from persistence
 */

/**
 * Create a reactive form with validation.
 *
 * @template T
 * @param {T} initialValues - Initial form values
 * @param {Object<string, ValidationRule[]>} [validationSchema={}] - Validation rules per field
 * @param {FormOptions} [options={}] - Form configuration
 * @returns {Object} Form state and controls
 *
 * @example
 * const { fields, handleSubmit, isValid, reset } = useForm(
 *   { email: '', password: '' },
 *   {
 *     email: [validators.required(), validators.email()],
 *     password: [validators.required(), validators.minLength(8)]
 *   },
 *   {
 *     onSubmit: (values) => console.log('Submit:', values)
 *   }
 * );
 *
 * // In view
 * el('input', { value: fields.email.value.get(), onInput: fields.email.onChange });
 * el('span.error', fields.email.error.get());
 */
export function useForm(initialValues, validationSchema = {}, options = {}) {
  const {
    validateOnChange = true,
    validateOnBlur = true,
    validateOnSubmit = true,
    onSubmit,
    onError,
    mode = 'onChange',
    validate: formValidate,
    persist = false,
    persistKey = 'pulse-form-draft',
    persistDebounce = 300,
    persistExclude = []
  } = options;

  // ========================================================================
  // Draft Persistence: Restore saved draft (#36)
  // ========================================================================

  let restoredValues = { ...initialValues };
  const canPersist = persist && isLocalStorageAvailable();

  if (canPersist) {
    try {
      const savedDraft = localStorage.getItem(persistKey);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (parsed && typeof parsed === 'object') {
          for (const key of Object.keys(initialValues)) {
            if (Object.hasOwn(parsed, key) && !persistExclude.includes(key)) {
              restoredValues[key] = parsed[key];
            }
          }
        }
      }
    } catch {
      // Ignore parse errors — use initial values
    }
  }

  // Create field states
  const fields = {};
  const fieldNames = Object.keys(initialValues);
  const validations = {};

  for (const name of fieldNames) {
    const startValue = restoredValues[name];

    const value = pulse(startValue);
    // Baseline for dirty tracking: moves when reset(newValues) is called
    const initial = pulse(initialValues[name]);
    const error = pulse(null);
    const touched = pulse(false);
    const validating = pulse(false);
    const dirty = computed(() => !sameValue(value.get(), initial.get()));
    const valid = computed(() => error.get() === null && !validating.get());

    const validation = createValidation(
      value, error, validating,
      (Object.hasOwn(validationSchema, name) && validationSchema[name]) || [],
      peekValues
    );
    validations[name] = validation;

    // Event handlers
    const onChange = (eventOrValue) => {
      value.set(eventValue(eventOrValue));
      if (validateOnChange && (mode === 'onChange' || touched.peek())) {
        validation.validate();
      }
    };

    const onBlur = () => {
      touched.set(true);
      if (validateOnBlur) {
        validation.validate();
      }
    };

    const onFocus = () => {
      // Could be used for analytics or UI effects
    };

    const resetField = (to = initial.peek()) => {
      validation.cancel(); // Cancel pending async validation
      batch(() => {
        initial.set(to);
        value.set(to);
        error.set(null);
        touched.set(false);
      });
    };

    fields[name] = {
      value,
      error,
      touched,
      dirty,
      valid,
      validating,
      validate: validation.validate,
      validateSync: validation.validateSync,
      onChange,
      onBlur,
      onFocus,
      reset: () => resetField(),
      setError: (msg) => error.set(msg),
      clearError: () => error.set(null)
    };
    validation.resetTo = resetField;
  }

  // ========================================================================
  // Form-level state
  // ========================================================================

  const isSubmitting = pulse(false);
  const submitCount = pulse(0);
  const submitError = pulse(null);     // #29: Server-side submit error
  const formError = pulse(null);       // #32: Form-level validation error

  // ========================================================================
  // Draft Persistence: hasDraft state (#36)
  // ========================================================================

  const hasDraft = pulse(canPersist && (() => {
    try {
      return localStorage.getItem(persistKey) !== null;
    } catch {
      // localStorage may be unavailable (private browsing, quota exceeded)
      return false;
    }
  })());

  // ========================================================================
  // Computed form state
  // ========================================================================

  const isValid = computed(() => {
    // All fields must be valid AND no form-level error
    return fieldNames.every(name => fields[name].valid.get()) && formError.get() === null;
  });

  const isValidating = computed(() => {
    return fieldNames.some(name => fields[name].validating.get());
  });

  const isDirty = computed(() => {
    return fieldNames.some(name => fields[name].dirty.get());
  });

  const isTouched = computed(() => {
    return fieldNames.some(name => fields[name].touched.get());
  });

  const errors = computed(() => {
    const result = {};
    for (const name of fieldNames) {
      const err = fields[name].error.get();
      if (err) result[name] = err;
    }
    // Include form-level error under _form key
    const fErr = formError.get();
    if (fErr) result._form = fErr;
    return result;
  });

  /**
   * Get current form values
   */
  function getValues() {
    const values = {};
    for (const name of fieldNames) {
      values[name] = fields[name].value.get();
    }
    return values;
  }

  /**
   * Current values without tracking (used by validators, so validating inside
   * an effect does not subscribe it to every field)
   */
  function peekValues() {
    const values = {};
    for (const name of fieldNames) {
      values[name] = fields[name].value.peek();
    }
    return values;
  }

  /**
   * Set multiple values at once
   */
  function setValues(newValues, shouldValidate = false) {
    batch(() => {
      for (const [name, value] of Object.entries(newValues)) {
        if (fields[name]) {
          fields[name].value.set(value);
        }
      }
    });

    if (shouldValidate) {
      validateAll();
    }
  }

  /**
   * Set a single field value
   */
  function setValue(name, value, shouldValidate = false) {
    if (fields[name]) {
      fields[name].value.set(value);
      if (shouldValidate) {
        fields[name].validate();
      }
    }
  }

  // ========================================================================
  // Form-Level Validation (#32)
  // ========================================================================

  /**
   * Run form-level validation (cross-field)
   * @returns {Promise<boolean>} true if valid
   */
  async function runFormLevelValidation() {
    if (!formValidate) return true;

    const allValues = peekValues();
    let result;
    try {
      result = formValidate(allValues);
      // Support async validate functions
      if (result && typeof result.then === 'function') {
        result = await result;
      }
    } catch (err) {
      formError.set(err.message || 'Form validation failed');
      return false;
    }

    // Keep only real messages: { email: null } or { email: undefined } means "no error"
    const entries = result && typeof result === 'object'
      ? Object.entries(result).filter(([, message]) => message != null && message !== false && message !== '')
      : [];
    if (entries.length === 0) {
      formError.set(null);
      return true;
    }

    // Apply errors to fields and form
    batch(() => {
      for (const [key, message] of entries) {
        if (key === '_form') {
          formError.set(message);
        } else if (fields[key]) {
          fields[key].error.set(message);
        }
      }
    });

    return false;
  }

  /**
   * Validate all fields (sync only, for immediate check)
   */
  function validateAllSync() {
    let allValid = true;
    for (const name of fieldNames) {
      if (!fields[name].validateSync()) {
        allValid = false;
      }
    }
    return allValid;
  }

  /**
   * Validate all fields (sync + async) + form-level validation
   * @returns {Promise<boolean>}
   */
  async function validateAll() {
    // Clear form-level error before re-validating
    formError.set(null);

    // Sync rules run at once, async ones in parallel. A run superseded by a
    // newer one resolves with the newer result; null only means the field was
    // reset meanwhile.
    const results = await Promise.all(
      fieldNames.map(name => fields[name].validate())
    );
    let allValid = !results.includes(false);

    // Run form-level validation if field-level passed
    if (allValid && formValidate) {
      allValid = await runFormLevelValidation();
    }

    return allValid;
  }

  // ========================================================================
  // Draft Persistence Helpers (#36)
  // ========================================================================

  let persistTimer = null;

  /**
   * Save current form values to localStorage
   */
  function saveDraft() {
    if (!canPersist) return;
    try {
      const values = getValues();
      const filtered = {};
      for (const [key, val] of Object.entries(values)) {
        if (!persistExclude.includes(key)) {
          // Only persist JSON-serializable values
          if (val !== undefined && typeof val !== 'function' && !(typeof val === 'object' && val !== null && typeof val.then === 'function')) {
            filtered[key] = val;
          }
        }
      }
      localStorage.setItem(persistKey, JSON.stringify(filtered));
      hasDraft.set(true);
    } catch {
      // Ignore storage errors (quota exceeded, etc.)
    }
  }

  /**
   * Clear saved draft from localStorage
   */
  function clearDraft() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    if (isLocalStorageAvailable()) {
      try {
        localStorage.removeItem(persistKey);
      } catch {
        // localStorage may throw if storage is restricted; safe to ignore on cleanup
      }
    }
    hasDraft.set(false);
  }

  /**
   * Debounced draft save - schedules a save after persistDebounce ms
   */
  function scheduleDraftSave() {
    if (!canPersist) return;
    if (persistTimer) {
      clearTimeout(persistTimer);
    }
    persistTimer = setTimeout(saveDraft, persistDebounce);
  }

  // Set up draft persistence effect
  let disposePersist = null;
  if (canPersist) {
    let firstRun = true;
    // Watch for field value changes and debounce-save
    disposePersist = effect(() => {
      // Track all field values
      for (const name of fieldNames) {
        fields[name].value.get();
      }
      // An untouched form does not create a draft
      if (firstRun) {
        firstRun = false;
        return;
      }
      scheduleDraftSave();
    });
  }

  // ========================================================================
  // Form Control Methods
  // ========================================================================

  /**
   * Reset form to initial values
   */
  function reset(newValues) {
    batch(() => {
      for (const name of fieldNames) {
        // New values become the baseline for dirty tracking; null is a value
        validations[name].resetTo(
          newValues && Object.hasOwn(newValues, name) ? newValues[name] : initialValues[name]
        );
      }
      isSubmitting.set(false);
      submitError.set(null);
      formError.set(null);
    });

    // Clear draft on reset
    if (canPersist) {
      clearDraft();
    }
  }

  /**
   * Handle form submission
   */
  async function handleSubmit(event) {
    if (event?.preventDefault) {
      event.preventDefault();
    }

    // Ignore a second submit while one is running (double click, Enter + click)
    if (isSubmitting.peek()) return false;

    batch(() => {
      submitCount.update(c => c + 1);
      submitError.set(null);  // #29: Clear previous submit error
      isSubmitting.set(true);
      // Mark all fields as touched
      for (const name of fieldNames) {
        fields[name].touched.set(true);
      }
    });

    try {
      // Validate if required
      if (validateOnSubmit) {
        const valid = await validateAll();
        if (!valid) {
          if (onError) {
            onError(errors.peek());
          }
          return false;
        }
      }

      if (onSubmit) {
        await onSubmit(peekValues());
      }

      // Clear draft on successful submit
      if (canPersist) {
        clearDraft();
      }

      return true;
    } catch (err) {
      const errorMessage = (typeof err === 'string' ? err : err?.message) || 'Submit failed';
      submitError.set(errorMessage);  // #29: Set reactive submit error
      if (onError) {
        onError({ _form: errorMessage });
      }
      return false;
    } finally {
      isSubmitting.set(false);
    }
  }

  /**
   * Set form-level or field errors
   */
  function setErrors(errorMap) {
    batch(() => {
      for (const [name, message] of Object.entries(errorMap)) {
        if (name === '_form') {
          formError.set(message);
        } else if (fields[name]) {
          fields[name].error.set(message);
        }
      }
    });
  }

  /**
   * Clear all errors (field-level and form-level)
   */
  function clearErrors() {
    batch(() => {
      for (const name of fieldNames) {
        fields[name].error.set(null);
      }
      formError.set(null);
      submitError.set(null);
    });
  }

  /**
   * Clear form-level error only
   */
  function clearFormError() {
    formError.set(null);
  }

  const dispose = () => {
    // Clear persist timer
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    disposePersist?.();
    disposePersist = null;
    // Cancel async validations (pending promises settle, timers are cleared)
    for (const name of fieldNames) {
      validations[name].cancel();
    }
  };
  onCleanup(dispose);

  return {
    fields,
    isValid,
    isValidating,
    isDirty,
    isTouched,
    isSubmitting,
    submitCount,
    submitError,         // #29: Reactive submit error
    formError,           // #32: Form-level validation error
    errors,
    getValues,
    setValues,
    setValue,
    validateAll,
    validateAllSync,
    reset,
    handleSubmit,
    setErrors,
    clearErrors,
    clearFormError,      // #32: Clear form-level error
    hasDraft,            // #36: Whether a saved draft exists
    clearDraft,          // #36: Clear saved draft
    dispose
  };
}

/**
 * Create a single reactive field (for use outside of useForm)
 *
 * @param {any} initialValue - Initial field value
 * @param {ValidationRule[]} [rules=[]] - Validation rules
 * @param {Object} [options={}] - Field options
 * @param {boolean} [options.validateOnChange=true] - Validate on change (after touched)
 * @param {boolean} [options.validateOnBlur=true] - Validate on blur
 * @returns {Object} Field state and controls
 *
 * @example
 * const email = useField('', [validators.required(), validators.email()]);
 *
 * // With async validation
 * const username = useField('', [
 *   validators.required(),
 *   validators.asyncUnique(async (value) => checkUsernameAvailable(value))
 * ]);
 *
 * // Bind to input
 * el('input', { value: email.value.get(), onInput: email.onChange, onBlur: email.onBlur });
 */
export function useField(initialValue, rules = [], options = {}) {
  const { validateOnChange = true, validateOnBlur = true } = options;

  const value = pulse(initialValue);
  const error = pulse(null);
  const touched = pulse(false);
  const validating = pulse(false);
  const dirty = computed(() => !sameValue(value.get(), initialValue));
  const valid = computed(() => error.get() === null && !validating.get());

  // A standalone field has no siblings: validators get an empty allValues
  const validation = createValidation(value, error, validating, rules, () => ({}));

  const onChange = (eventOrValue) => {
    value.set(eventValue(eventOrValue));
    if (validateOnChange && touched.peek()) {
      validation.validate();
    }
  };

  const onBlur = () => {
    touched.set(true);
    if (validateOnBlur) {
      validation.validate();
    }
  };

  const reset = () => {
    validation.cancel(); // Cancel any pending async validation
    batch(() => {
      value.set(initialValue);
      error.set(null);
      touched.set(false);
    });
  };

  const dispose = validation.cancel;
  onCleanup(dispose);

  return {
    value,
    error,
    touched,
    dirty,
    valid,
    validating,
    validate: validation.validate,
    validateSync: validation.validateSync,
    onChange,
    onBlur,
    reset,
    setError: (msg) => error.set(msg),
    clearError: () => error.set(null),
    dispose
  };
}

/**
 * Create a field array for dynamic lists of fields
 *
 * @template T
 * @param {T[]} initialValues - Initial array of values
 * @param {ValidationRule[]} [itemRules=[]] - Validation rules for each item
 * @returns {Object} Field array state and controls
 *
 * @example
 * const tags = useFieldArray(['tag1', 'tag2'], [validators.required()]);
 *
 * // Add new tag
 * tags.append('tag3');
 *
 * // Remove tag
 * tags.remove(0);
 *
 * // Render items
 * tags.fields.get().forEach((field, index) => {
 *   el('input', { value: field.value.get(), onInput: field.onChange });
 *   el('button', { onClick: () => tags.remove(index) }, 'Remove');
 * });
 */
export function useFieldArray(initialValues = [], itemRules = []) {
  // Create field for each initial value
  const createField = (value) => useField(value, itemRules);

  const fieldsArray = pulse(initialValues.map(createField));
  const inRange = (i) => Number.isInteger(i) && i >= 0 && i < fieldsArray.peek().length;
  // Removed fields stop their pending async validation
  const drop = (list) => list.forEach(f => f.dispose());

  // Computed values
  const values = computed(() => fieldsArray.get().map(f => f.value.get()));
  const errors = computed(() => fieldsArray.get().map(f => f.error.get()));
  const isValid = computed(() => fieldsArray.get().every(f => f.valid.get()));

  const append = (value) => {
    fieldsArray.update(arr => [...arr, createField(value)]);
  };

  const prepend = (value) => {
    fieldsArray.update(arr => [createField(value), ...arr]);
  };

  const insert = (index, value) => {
    fieldsArray.update(arr => {
      const newArr = [...arr];
      newArr.splice(index, 0, createField(value));
      return newArr;
    });
  };

  const remove = (index) => {
    if (!inRange(index)) return;
    const arr = fieldsArray.peek();
    drop([arr[index]]);
    fieldsArray.set(arr.filter((_, i) => i !== index));
  };

  const move = (from, to) => {
    if (!inRange(from) || !inRange(to)) return;
    fieldsArray.update(arr => {
      const newArr = [...arr];
      const [item] = newArr.splice(from, 1);
      newArr.splice(to, 0, item);
      return newArr;
    });
  };

  const swap = (indexA, indexB) => {
    if (!inRange(indexA) || !inRange(indexB)) return;
    fieldsArray.update(arr => {
      const newArr = [...arr];
      [newArr[indexA], newArr[indexB]] = [newArr[indexB], newArr[indexA]];
      return newArr;
    });
  };

  const replace = (index, value) => {
    if (!inRange(index)) return;
    fieldsArray.update(arr => {
      const newArr = [...arr];
      drop([newArr[index]]);
      newArr[index] = createField(value);
      return newArr;
    });
  };

  const reset = (newValues = initialValues) => {
    drop(fieldsArray.peek());
    fieldsArray.set(newValues.map(createField));
  };

  /**
   * Validate all fields synchronously only
   */
  const validateAllSync = () => {
    const results = fieldsArray.peek().map(f => f.validateSync());
    return results.every(r => r);
  };

  /**
   * Validate all fields (sync + async)
   */
  const validateAll = async () => {
    // Sync rules run at once, async ones in parallel
    const asyncResults = await Promise.all(
      fieldsArray.peek().map(f => f.validate())
    );

    return asyncResults.every(r => r === true);
  };

  const dispose = () => {
    drop(fieldsArray.peek());
  };
  onCleanup(dispose);

  return {
    fields: fieldsArray,
    values,
    errors,
    isValid,
    append,
    prepend,
    insert,
    remove,
    move,
    swap,
    replace,
    reset,
    validateAll,
    validateAllSync,
    dispose
  };
}

// ============================================================================
// File Upload Field (#34)
// ============================================================================

/**
 * Create a reactive file upload field with drag-and-drop, preview, and validation.
 *
 * @param {Object} [options={}] - File field options
 * @param {string[]} [options.accept] - Allowed MIME types (e.g. ['image/png', 'image/jpeg'])
 * @param {number} [options.maxSize] - Maximum file size in bytes
 * @param {boolean} [options.multiple=false] - Allow multiple files
 * @param {number} [options.maxFiles=Infinity] - Maximum number of files (when multiple=true)
 * @param {boolean} [options.preview=false] - Generate preview URLs for image files
 * @param {function(File[]): boolean|string} [options.validate] - Custom validation function
 * @returns {Object} File field state and controls
 *
 * @example
 * const avatar = useFileField({
 *   accept: ['image/png', 'image/jpeg'],
 *   maxSize: 5 * 1024 * 1024,
 *   preview: true
 * });
 *
 * // Input binding
 * el('input[type=file]', { onchange: avatar.onChange, accept: 'image/*' });
 *
 * // Drop zone
 * el('.dropzone', {
 *   ondragenter: avatar.onDragEnter,
 *   ondragover: avatar.onDragOver,
 *   ondragleave: avatar.onDragLeave,
 *   ondrop: avatar.onDrop,
 *   class: () => avatar.isDragging.get() ? 'drag-over' : ''
 * });
 */
export function useFileField(options = {}) {
  const {
    accept,
    maxSize,
    multiple = false,
    maxFiles = Infinity,
    preview = false,
    validate: customValidate
  } = options;

  // Reactive state
  const files = pulse([]);
  const previews = pulse([]);
  const error = pulse(null);
  const touched = pulse(false);
  const isDragging = pulse(false);
  const valid = computed(() => error.get() === null);
  // dragenter/dragleave also fire when the pointer crosses child elements
  let dragDepth = 0;

  // Track object URLs for cleanup
  let previewUrls = [];

  /**
   * Check if URL.createObjectURL is available (SSR-safe)
   */
  function canCreateObjectURL() {
    return typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
  }

  /**
   * Revoke all existing preview URLs to prevent memory leaks
   */
  function revokePreviewUrls() {
    if (canCreateObjectURL()) {
      for (const url of previewUrls) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke errors
        }
      }
    }
    previewUrls = [];
    previews.set([]);
  }

  /**
   * Generate preview URLs for image files
   */
  function generatePreviews(fileList) {
    if (!preview || !canCreateObjectURL()) return;

    revokePreviewUrls();

    const urls = [];
    for (const file of fileList) {
      if (file.type && file.type.startsWith('image/')) {
        const url = URL.createObjectURL(file);
        urls.push(url);
        previewUrls.push(url);
      } else {
        urls.push(null);
      }
    }
    previews.set(urls);
  }

  /**
   * Validate files against constraints
   * @param {File[]} fileList - Files to validate
   * @returns {string|null} Error message or null
   */
  function validateFiles(fileList) {
    if (fileList.length === 0) return null;

    // Check file count
    if (!multiple && fileList.length > 1) {
      return 'Only one file is allowed';
    }
    if (multiple && fileList.length > maxFiles) {
      return `Maximum ${maxFiles} files allowed`;
    }

    // Check each file
    for (const file of fileList) {
      // Type validation
      if (accept && accept.length > 0) {
        const fileType = file.type || '';
        const matched = accept.some(type => {
          const t = type.trim().toLowerCase();
          if (t.startsWith('.')) {
            // Extension match: .pdf matches report.PDF
            return String(file.name || '').toLowerCase().endsWith(t);
          }
          if (t.endsWith('/*')) {
            // Wildcard match: image/* matches image/png (not imagery/x)
            return fileType.toLowerCase().startsWith(t.slice(0, -1));
          }
          return fileType.toLowerCase() === t;
        });
        if (!matched) {
          return `File type "${fileType || 'unknown'}" is not allowed`;
        }
      }

      // Size validation
      if (maxSize && file.size > maxSize) {
        const size = maxSize >= 1024 * 1024
          ? `${+(maxSize / (1024 * 1024)).toFixed(1)}MB`
          : maxSize >= 1024 ? `${+(maxSize / 1024).toFixed(1)}KB` : `${maxSize} bytes`;
        return `File "${file.name}" exceeds maximum size of ${size}`;
      }
    }

    // Custom validation
    if (customValidate) {
      const result = customValidate(fileList);
      if (typeof result === 'string') return result;
      if (result === false) return 'Invalid file';
    }

    return null;
  }

  /**
   * Process and set files
   * @param {File[]} fileList - Files to set
   */
  function setFiles(fileList) {
    touched.set(true);

    const fileArray = Array.from(fileList);
    const validationError = validateFiles(fileArray);

    if (validationError) {
      error.set(validationError);
      return;
    }

    error.set(null);
    files.set(fileArray);
    generatePreviews(fileArray);
  }

  // Event handlers
  const onChange = (event) => {
    const inputFiles = event?.target?.files;
    if (inputFiles) {
      setFiles(inputFiles);
    }
  };

  const onDragEnter = (event) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepth++;
    isDragging.set(true);
  };

  const onDragOver = (event) => {
    event.preventDefault();
    event.stopPropagation();
    isDragging.set(true);
  };

  const onDragLeave = (event) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) isDragging.set(false);
  };

  const onDrop = (event) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepth = 0;
    isDragging.set(false);

    const droppedFiles = event?.dataTransfer?.files;
    if (droppedFiles && droppedFiles.length > 0) {
      setFiles(droppedFiles);
    }
  };

  const clear = () => {
    revokePreviewUrls();
    batch(() => {
      files.set([]);
      error.set(null);
    });
  };

  const removeFile = (index) => {
    const currentFiles = files.get();
    if (index < 0 || index >= currentFiles.length) return;

    const newFiles = currentFiles.filter((_, i) => i !== index);

    // Revoke removed preview URL
    if (preview && canCreateObjectURL()) {
      const currentPreviews = previews.get();
      // Revoke the URL at this file index (may be null for non-image files)
      if (currentPreviews[index]) {
        try {
          URL.revokeObjectURL(currentPreviews[index]);
        } catch {
          // Object URL may already be revoked; safe to ignore
        }
      }
      const newPreviews = currentPreviews.filter((_, i) => i !== index);
      // Rebuild previewUrls from the filtered previews to avoid index mismatch
      previewUrls = newPreviews.filter(Boolean);
      previews.set(newPreviews);
    }

    files.set(newFiles);

    // Re-validate remaining files
    if (newFiles.length > 0) {
      const validationError = validateFiles(newFiles);
      error.set(validationError);
    } else {
      error.set(null);
    }
  };

  const reset = () => {
    revokePreviewUrls();
    dragDepth = 0;
    batch(() => {
      files.set([]);
      error.set(null);
      touched.set(false);
      isDragging.set(false);
    });
  };

  const dispose = () => {
    revokePreviewUrls();
  };
  onCleanup(dispose);

  return {
    files,
    previews,
    error,
    touched,
    valid,
    isDragging,
    onChange,
    onDragEnter,
    onDragOver,
    onDragLeave,
    onDrop,
    clear,
    removeFile,
    reset,
    dispose
  };
}

export default {
  useForm,
  useField,
  useFieldArray,
  useFileField,
  validators
};
