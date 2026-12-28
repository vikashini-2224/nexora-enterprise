import { useState } from 'react';
import { AlertTriangle, Check, Upload, X } from 'lucide-react';

export interface OnboardedClientPayload {
  id: string;
  name: string;
  displayName: string;
  industry: string;
  email: string;
  phone: string;
  assignedEmployee: string;
  services: string[];
  regNumber: string;
  taxId: string;
}

interface NewClientOnboardingModalProps {
  nextClientId: string;
  existingClients: { id: string; name: string; regNumber: string; taxId: string }[];
  onClose: () => void;
  onCreate: (payload: OnboardedClientPayload) => void;
}

const STEPS = [
  'Company Info',
  'Contacts',
  'Services',
  'Engagement',
  'Billing',
  'Documents & Review',
];

const SERVICES = [
  'Tax Return',
  'GST Filing',
  'TDS',
  'Accounting',
  'Bookkeeping',
  'Audit',
  'Compliance',
  'Financial Reporting',
];

export function NewClientOnboardingModal({
  nextClientId,
  existingClients,
  onClose,
  onCreate,
}: NewClientOnboardingModalProps) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Company Info
  const [legalName, setLegalName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [companyType, setCompanyType] = useState('Private Limited');
  const [industry, setIndustry] = useState('Technology');
  const [regNumber, setRegNumber] = useState('');
  const [taxId, setTaxId] = useState('');
  const [address, setAddress] = useState('');
  const [country, setCountry] = useState('United States');

  // Step 2: Contacts
  const [contacts, setContacts] = useState([
    { name: '', designation: 'CFO', email: '', phone: '', primary: true },
  ]);

  // Step 3: Services
  const [selectedServices, setSelectedServices] = useState<string[]>(['Tax Return']);

  // Step 4: Engagement
  const [startDate, setStartDate] = useState('2027-01-01');
  const [assignedAccountant, setAssignedAccountant] = useState('Priya Srinivasan');
  const [engagementManager, setEngagementManager] = useState('Vikashini');
  const [frequency, setFrequency] = useState('Monthly');

  // Step 5: Billing
  const [billingAddress, setBillingAddress] = useState('');
  const [billingEmail, setBillingEmail] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('Net 30');
  const [currency, setCurrency] = useState('USD');

  // Step 6: Documents
  const [uploadedDocs, setUploadedDocs] = useState<string[]>([]);

  const validateStep = () => {
    setError(null);
    if (step === 0 && !legalName.trim()) {
      setError('Legal Company Name is required.');
      return false;
    }
    if (step === 1) {
      const primary = contacts[0];
      if (!primary.name.trim() || !primary.email.trim() || !primary.phone.trim()) {
        setError('Primary Contact Name, Email, and Phone are required.');
        return false;
      }
    }
    if (step === 2 && selectedServices.length === 0) {
      setError('Select at least one accounting service.');
      return false;
    }
    return true;
  };

  const handleFinalCreate = () => {
    const duplicate = existingClients.find(
      (c) =>
        c.name.toLowerCase() === legalName.trim().toLowerCase() ||
        (regNumber && c.regNumber === regNumber) ||
        (taxId && c.taxId === taxId)
    );
    if (duplicate) {
      setError(`Duplicate client detected: ${duplicate.id} · ${duplicate.name}`);
      return;
    }

    onCreate({
      id: nextClientId,
      name: legalName.trim(),
      displayName: displayName.trim() || legalName.trim(),
      industry,
      email: contacts[0].email.trim(),
      phone: contacts[0].phone.trim(),
      assignedEmployee: assignedAccountant,
      services: selectedServices,
      regNumber: regNumber || `REG-${Math.floor(1000 + Math.random() * 9000)}`,
      taxId: taxId || `TAX-${Math.floor(1000 + Math.random() * 9000)}`,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-2xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">New Client Onboarding</h2>
            <p className="text-xs text-slate-500">Client ID: {nextClientId} · Initial Status: Onboarding</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 overflow-x-auto">
          {STEPS.map((label, idx) => (
            <div key={label} className="flex items-center gap-1.5 shrink-0">
              <span
                className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center ${
                  idx < step
                    ? 'bg-emerald-600 text-white'
                    : idx === step
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {idx < step ? <Check className="w-3 h-3" /> : idx + 1}
              </span>
              <span
                className={`text-xs font-medium ${
                  idx === step ? 'text-slate-900' : 'text-slate-500'
                }`}
              >
                {label}
              </span>
              {idx < STEPS.length - 1 && <span className="text-slate-300 mx-1">/</span>}
            </div>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}

          {step === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input placeholder="Legal Company Name *" value={legalName} onChange={(e) => setLegalName(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
              <input placeholder="Display Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
              <input placeholder="Company Type" value={companyType} onChange={(e) => setCompanyType(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
              <input placeholder="Industry" value={industry} onChange={(e) => setIndustry(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
              <input placeholder="Registration Number" value={regNumber} onChange={(e) => setRegNumber(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
              <input placeholder="Tax Identification Number" value={taxId} onChange={(e) => setTaxId(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
              <input placeholder="Registered Address" value={address} onChange={(e) => setAddress(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2 sm:col-span-2" />
              <input placeholder="Country" value={country} onChange={(e) => setCountry(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              {contacts.map((ct, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    placeholder="Contact Name *"
                    value={ct.name}
                    onChange={(e) =>
                      setContacts((prev) => prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c)))
                    }
                    className="border border-slate-200 rounded-lg px-3 py-1.5"
                  />
                  <input
                    placeholder="Designation"
                    value={ct.designation}
                    onChange={(e) =>
                      setContacts((prev) => prev.map((c, i) => (i === idx ? { ...c, designation: e.target.value } : c)))
                    }
                    className="border border-slate-200 rounded-lg px-3 py-1.5"
                  />
                  <input
                    placeholder="Email *"
                    value={ct.email}
                    onChange={(e) =>
                      setContacts((prev) => prev.map((c, i) => (i === idx ? { ...c, email: e.target.value } : c)))
                    }
                    className="border border-slate-200 rounded-lg px-3 py-1.5"
                  />
                  <input
                    placeholder="Phone *"
                    value={ct.phone}
                    onChange={(e) =>
                      setContacts((prev) => prev.map((c, i) => (i === idx ? { ...c, phone: e.target.value } : c)))
                    }
                    className="border border-slate-200 rounded-lg px-3 py-1.5"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setContacts((prev) => [...prev, { name: '', designation: '', email: '', phone: '', primary: false }])
                }
                className="text-blue-600 font-semibold hover:underline"
              >
                + Add Another Contact
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-wrap gap-2">
              {SERVICES.map((srv) => {
                const active = selectedServices.includes(srv);
                return (
                  <button
                    key={srv}
                    type="button"
                    onClick={() =>
                      setSelectedServices((prev) =>
                        active ? prev.filter((s) => s !== srv) : [...prev, srv]
                      )
                    }
                    className={`px-3 py-2 rounded-lg border font-medium ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {srv}
                  </button>
                );
              })}
            </div>
          )}

          {step === 3 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Engagement Start Date</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Assigned Accountant</label>
                <select value={assignedAccountant} onChange={(e) => setAssignedAccountant(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2">
                  <option value="Priya Srinivasan">Priya Srinivasan</option>
                  <option value="Arun Kumar">Arun Kumar</option>
                  <option value="Divya Nair">Divya Nair</option>
                  <option value="Naveen Reddy">Naveen Reddy</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Engagement Manager</label>
                <input value={engagementManager} onChange={(e) => setEngagementManager(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Service Frequency</label>
                <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2">
                  <option value="Monthly">Monthly</option>
                  <option value="Quarterly">Quarterly</option>
                  <option value="Annually">Annually</option>
                </select>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setBillingAddress(address)}
                className="text-blue-600 font-semibold hover:underline"
              >
                Copy Registered Address
              </button>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input placeholder="Billing Address" value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2 sm:col-span-2" />
                <input placeholder="Billing Email" value={billingEmail} onChange={(e) => setBillingEmail(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
                <input placeholder="Payment Terms" value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
                <input placeholder="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2">
                <Upload className="w-5 h-5 text-blue-600 mx-auto" />
                <div className="font-medium text-slate-700">
                  Upload Registration, Tax Certificate, or Engagement Letter
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setUploadedDocs((prev) => [
                      ...prev,
                      `Engagement_Letter_${nextClientId}.pdf`,
                    ])
                  }
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-medium text-slate-700 hover:bg-slate-100"
                >
                  + Simulate Upload PDF
                </button>
                {uploadedDocs.length > 0 && (
                  <div className="text-emerald-700 font-medium">
                    Uploaded: {uploadedDocs.join(', ')}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1">
                <div className="font-bold text-slate-900 mb-1">Final Summary</div>
                <div><strong>Company:</strong> {legalName} ({industry})</div>
                <div><strong>Primary Contact:</strong> {contacts[0].name} · {contacts[0].email}</div>
                <div><strong>Services:</strong> {selectedServices.join(', ')}</div>
                <div><strong>Assigned Accountant:</strong> {assignedAccountant}</div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                onClick={() => setStep((s) => s - 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
              >
                Back
              </button>
            )}
            {step < STEPS.length - 1 ? (
              <button
                onClick={() => {
                  if (validateStep()) setStep((s) => s + 1);
                }}
                className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                Continue
              </button>
            ) : (
              <button
                onClick={handleFinalCreate}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                Create Client
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
