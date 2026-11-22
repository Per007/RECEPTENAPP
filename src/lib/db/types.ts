// Recipe type definitions
export type RecipeCategory =
    | 'hoofdgerecht'
    | 'voorgerecht'
    | 'dessert'
    | 'bijgerecht'
    | 'snack'
    | 'drank'
    | 'soep'
    | 'salade'
    | 'ontbijt'
    | 'anders';

export interface Recipe {
    id: string;
    title: string;
    category: RecipeCategory;
    ingredients?: string[];
    instructions?: string;
    photos: string[];  // Base64 encoded images
    photoIds: string[];  // Server-id per foto, in dezelfde volgorde als photos
    sourceUrl?: string;
    isFavorite: boolean;
    servings?: number;

    cookTime?: number;  // in minutes
    notes?: string;
    origin?: 'ai';  // 'ai' = automatisch geïmporteerd via GreenPT
    createdAt: Date;
    updatedAt: Date;
}

export interface RecipeFormData {
    title: string;
    category: RecipeCategory;
    ingredients?: string;  // Newline separated
    instructions?: string;
    photos: string[];
    sourceUrl?: string;
    servings?: number;

    cookTime?: number;
    notes?: string;
}

// Category metadata for display
/** Naam van het lijn-icoon in Icon.svelte, per categorie. */
export type CategoryIcon = `cat-${RecipeCategory}`;

export const CATEGORIES: { value: RecipeCategory; label: string; icon: CategoryIcon }[] = [
    { value: 'hoofdgerecht', label: 'Hoofdgerecht', icon: 'cat-hoofdgerecht' },
    { value: 'voorgerecht', label: 'Voorgerecht', icon: 'cat-voorgerecht' },
    { value: 'dessert', label: 'Dessert', icon: 'cat-dessert' },
    { value: 'bijgerecht', label: 'Bijgerecht', icon: 'cat-bijgerecht' },
    { value: 'snack', label: 'Snack', icon: 'cat-snack' },
    { value: 'drank', label: 'Drank', icon: 'cat-drank' },
    { value: 'soep', label: 'Soep', icon: 'cat-soep' },
    { value: 'salade', label: 'Salade', icon: 'cat-salade' },
    { value: 'ontbijt', label: 'Ontbijt', icon: 'cat-ontbijt' },
    { value: 'anders', label: 'Anders', icon: 'cat-anders' }
];

export function getCategoryLabel(category: RecipeCategory): string {
    return CATEGORIES.find(c => c.value === category)?.label || category;
}

export function getCategoryIcon(category: RecipeCategory): CategoryIcon {
    return CATEGORIES.find(c => c.value === category)?.icon ?? 'cat-anders';
}
