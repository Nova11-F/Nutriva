import { NO_ALLERGY } from "../../constants/childOptions";

export function buildChildData(values) {
  return {
    name: values.name.trim(),
    birthDate: values.birthDate,
    gender: values.gender,
    weight: values.weight === "" ? null : Number(values.weight),
    height: values.height === "" ? null : Number(values.height),
    headCircumference: values.headCircumference === "" ? null : Number(values.headCircumference),
    birthOrder: Number(values.birthOrder),
    photo: values.photo,
    birthWeight: values.birthWeight === "" ? null : Number(values.birthWeight),
    birthLength: values.birthLength === "" ? null : Number(values.birthLength),
    feedingType: values.feedingType,
    allergies: values.allergies.includes(NO_ALLERGY)
      ? []
      : [...new Set([...values.allergies, ...values.otherAllergies].map((allergy) => allergy.trim()).filter(Boolean))],
    favoriteFoods: values.favoriteFoods,
    dislikedFoods: values.dislikedFoods,
    medicalConditions: values.medicalConditions,
    medicalNotes: values.medicalNotes.trim(),
  };
}
