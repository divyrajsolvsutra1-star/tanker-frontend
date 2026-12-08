import CrudModule from "@/components/business/CrudModule";

export default function CustomersPage() {
  return (
    <CrudModule
      title="Customers & Companies"
      description="Manage customers, credit terms, and amounts already owed to your business."
      path="customers"
      module="customers"
      fields={[
        {
          name: "customerType",
          label: "Customer Type",
          required: true,
          options: [
            { value: "company", label: "Company" },
            { value: "individual", label: "Individual" },
          ],
        },
        {
          name: "name",
          label: "Company / Customer Name",
          required: true,
          placeholder: "e.g. Gujarat Roadways Pvt Ltd",
        },
        {
          name: "mobileNumber",
          label: "Contact Person Mobile",
          type: "tel",
          inputMode: "numeric",
          maxLength: 10,
          pattern: "[6-9][0-9]{9}",
          placeholder: "10-digit mobile number",
          validationMessage: "Enter a valid 10-digit mobile number (starting 6-9).",
        },
        {
          name: "gstNumber",
          label: "GST Number",
          maxLength: 15,
          pattern: "[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]",
          placeholder: "15-character GSTIN (optional)",
          validationMessage: "Enter a valid 15-character GSTIN.",
        },
        {
          name: "creditLimit",
          label: "Credit Limit (₹)",
          type: "number",
          min: 0,
          placeholder: "Set a positive limit to allow credit",
          helpText: "A positive limit is required before this customer can use credit. 0 blocks credit.",
        },
        {
          name: "ownerName",
          label: "Owner Name",
          placeholder: "Name of the business owner",
        },
        {
          name: "contactPerson",
          label: "Contact Person Name",
          placeholder: "Person we speak to at this company",
        },
        {
          name: "address",
          label: "Address",
          placeholder: "Billing / site address",
        },
        {
          name: "openingBalance",
          label: "Starting Amount Due (₹)",
          type: "number",
          min: 0,
          placeholder: "Amount this customer already owes",
          helpText: "Enter the unpaid amount from before you started using this system. Leave 0 if nothing is due.",
        },
        {
          name: "paymentTerms",
          label: "Payment Terms",
          required: true,
          options: [
            { value: "immediate", label: "Immediate" },
            { value: "15_days", label: "15 Days" },
            { value: "30_days", label: "30 Days" },
            { value: "other", label: "Other" },
          ],
          updateValues: (value): Record<string, string | number> =>
            value === "other" ? {} : { creditPeriod: 0 },
        },
        {
          name: "creditPeriod",
          label: "Credit Period (days)",
          type: "number",
          min: 1,
          placeholder: "Enter the number of credit days",
          helpText: "Set the custom number of days for Other payment terms.",
          visibleWhen: (values) => values.paymentTerms === "other",
          requiredWhen: (values) => values.paymentTerms === "other",
          validate: (value, values) =>
            values.paymentTerms === "other" && Number(value) < 1
              ? "Enter at least 1 credit day for Other payment terms."
              : undefined,
        },
        {
          name: "status",
          label: "Status",
          options: [
            { value: "active", label: "Active" },
            { value: "inactive", label: "Inactive" },
          ],
        },
      ]}
    />
  );
}
