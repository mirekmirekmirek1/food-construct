/* exported dishes, loadDishes */
// Загрузка списка блюд через API.
// Описание API лежит в api.json, из него берём путь к списку блюд.
// Сам список блюд лежит в labs/api/dishes.json рядом со страницей.

const API_DESCRIPTION_URL = 'api.json';

// Папка с картинками блюд (относительно страницы lab7).
const IMAGE_FOLDER = '../images/menu/';

// Сюда попадают блюда после загрузки. Используется в order.js.
let dishes = [];

async function readJson(url) {
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(`Ошибка загрузки ${url}: ${response.status}`);
    }

    return response.json();
}

async function loadDishes() {
    const api = await readJson(API_DESCRIPTION_URL);

    // Ищем в описании API запрос, который отдаёт все блюда.
    const endpoint = api.endpoints.find(
        (item) => item.method === 'GET' && item.path.endsWith('/dishes')
    );

    if (!endpoint) {
        throw new Error('В api.json нет запроса для списка блюд');
    }

    // '/labs/api/dishes' -> 'labs/api/dishes.json' (путь внутри папки lab7).
    const data = await readJson(`${endpoint.path.slice(1)}.json`);

    if (!Array.isArray(data)) {
        throw new Error('Список блюд пришёл в неверном формате');
    }

    dishes = data.map((dish) => ({
        ...dish,
        image: IMAGE_FOLDER + dish.image
    }));

    return dishes;
}
