"use client";

import { useState } from "react";
import { OTHER_CATEGORY } from "@/lib/domain";

// Category dropdown. Choosing "Other" shows a "Custom category" field, which the server saves as the category.
export default function CategorySelect({ options, defaultValue }: { options: readonly string[]; defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <>
      <label>Category *
        <select name="category" required value={value} onChange={(e) => setValue(e.target.value)}>
          {options.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      {value === OTHER_CATEGORY ? (
        <label>Custom category<input name="customCategory" maxLength={60} required /></label>
      ) : null}
    </>
  );
}
