import {test,expect,type Page} from "@playwright/test";
import {clearExperienceFixtures,experienceActor,deleteExperienceActor,loginExperienceUser,EXPERIENCE_QA_PREFIX} from "./support/experience-fixtures";
test.use({actionTimeout:20_000});
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=","base64");
async function upload(page:Page) {
  const sheet=page.getByRole("dialog",{name:"Añadir foto",exact:true});
  await expect(async()=>{await page.getByRole("button",{name:"Añadir foto",exact:true}).click();await expect(sheet).toBeVisible({timeout:3_000});}).toPass({timeout:60_000});
  await sheet.getByLabel("Imagen",{exact:true}).setInputFiles({name:"recuerdo.png",mimeType:"image/png",buffer:png});
  await sheet.getByRole("button",{name:"Subir foto",exact:true}).click();
  await expect(sheet).not.toBeVisible();
}
async function addMoment(page:Page,name:string) {
  await page.getByRole("button",{name:"Añadir momento",exact:true}).click();
  const sheet=page.getByRole("dialog",{name:"Añadir momento",exact:true});
  await sheet.getByRole("textbox",{name:"Nombre del momento *",exact:true}).fill(name);
  await sheet.getByRole("button",{name:"Guardar momento",exact:true}).click();
  await expect(sheet).not.toBeVisible();
  // Esperar al refresco: guardar con la revisión vieja daría «conflict».
  await expect(page.getByRole("heading",{level:3,name,exact:true})).toBeVisible();
}
test("the detail leads with the cover, tells the trip as a story and opens photos in the viewer",async({page},testInfo)=>{
  test.setTimeout(240_000);
  const owner=await experienceActor("Viajera",true);
  const title=`${EXPERIENCE_QA_PREFIX}Escapada a Madrid`;
  try {
    await clearExperienceFixtures(owner.id);await loginExperienceUser(page,owner);
    await page.goto("/experiencias/nueva");await page.getByRole("textbox",{name:"Nombre *",exact:true}).fill(title);
    await page.getByRole("button",{name:"Guardar experiencia",exact:true}).click();await expect(page).toHaveURL(/\/experiencia\/[0-9a-f-]+$/);
    await addMoment(page,"Cena");await addMoment(page,"Museo");
    for(let i=0;i<3;i++) await upload(page);
    // Portada desde el visor → Opciones → Acciones de la foto.
    await page.getByRole("button",{name:"Abrir foto completa",exact:true}).first().click();
    const viewer=page.getByRole("dialog",{name:`Fotos de ${title}`,exact:true});
    await viewer.getByRole("button",{name:"Opciones",exact:true}).click();
    const options=page.getByRole("dialog",{name:"Opciones de la foto",exact:true});
    await options.getByRole("button",{name:"Acciones de la foto",exact:true}).click();
    await page.getByRole("menuitem",{name:"Usar como portada",exact:true}).click();
    await expect(options.getByText("Portada",{exact:true})).toBeVisible();
    await options.press("Escape");

    // Un invitado, para abrir el menú «Acciones de …» dentro de la tarjeta lateral.
    await page.getByRole("button",{name:"Añadir acompañante",exact:true}).click();
    const companionSheet=page.getByRole("dialog",{name:"Añadir acompañante",exact:true});
    await companionSheet.getByRole("radio",{name:"Invitado sin cuenta",exact:true}).check({force:true});
    await companionSheet.getByRole("textbox",{name:"Nombre del invitado",exact:true}).fill("Lucía");
    await companionSheet.getByRole("button",{name:"Añadir invitado",exact:true}).click();
    await expect(companionSheet).not.toBeVisible();
    await expect(page.getByRole("button",{name:"Acciones de Lucía",exact:true})).toBeVisible();

    // Ids de las fotos de la portada y la tira: lo único que debe pedirse a 390 px.
    let first=true;
    for(const viewport of [{width:390,height:844},{width:1280,height:900},{width:1440,height:900}]) {
      const requested=new Set<string>();
      const onRequest=(r:{url():string})=>{const m=/\/api\/experience-photos\/([0-9a-f-]+)/.exec(r.url());if(m) requested.add(m[1]);};
      page.on("request",onRequest);
      await page.setViewportSize(viewport);await page.reload();
      await expect(page.getByRole("heading",{level:1,name:title})).toBeVisible();
      await expect(page.locator('article[id^="moment-"]')).toHaveCount(3);
      await expect(page.getByRole("heading",{level:1})).toHaveCount(1);
      if(viewport.width===390) {
        await page.waitForLoadState("networkidle");
        const stripIds=await page.locator("ul").filter({has:page.getByRole("button",{name:/^Ver foto/})}).locator("img").evaluateAll(imgs=>imgs.map(i=>/\/api\/experience-photos\/([0-9a-f-]+)/.exec((i as HTMLImageElement).src)?.[1]).filter(Boolean));
        const coverId=await page.locator("header img").first().evaluate(i=>/\/api\/experience-photos\/([0-9a-f-]+)/.exec((i as HTMLImageElement).src)?.[1]);
        const expected=new Set([coverId,...stripIds]);
        expect(stripIds.length).toBe(2);
        for(const id of requested) expect(expected.has(id),`petición inesperada a la foto ${id}`).toBe(true);
        // Las miniaturas del mosaico (mismas fotos que la tira, así que los ids no las delatan):
        // lazy y dentro de un bloque display:none, que es lo que impide al navegador pedirlas.
        const tiles=await page.locator("header button").filter({has:page.locator('img[loading="lazy"]')}).evaluateAll(bs=>bs.map(b=>({lazy:b.querySelector("img")!.loading,shown:getComputedStyle(b.parentElement!).display!=="none"})));
        expect(tiles.length).toBe(2);
        for(const tile of tiles) {expect(tile.lazy).toBe("lazy");expect(tile.shown).toBe(false);}
      }
      if(viewport.width>=1024) {
        // Mosaico: el h1 cae dentro de la portada y la tira no se ve.
        const gap=await page.getByRole("heading",{level:1}).evaluate(h=>h.closest("header")!.getBoundingClientRect().bottom-h.getBoundingClientRect().bottom);
        expect(gap).toBeLessThan(60);
        await expect(page.locator("ul").filter({has:page.getByRole("button",{name:/^Ver foto/})})).toBeHidden();
      }
      if(viewport.width>=768) {
        await expect(page.getByText("Dónde",{exact:true}).first()).toBeVisible();
        await expect(page.getByText("3 momentos",{exact:true}).first()).toBeVisible();
      }
      // Tira → visor, teclado y Esc con vuelta del foco.
      const thumb=page.getByRole("button",{name:"Ver foto 2 de 3",exact:true}).first();
      await thumb.click();
      await expect(viewer.getByText("2 / 3",{exact:true})).toBeVisible();
      await page.keyboard.press("ArrowRight");await expect(viewer.getByText("3 / 3",{exact:true})).toBeVisible();
      await page.keyboard.press("Escape");await expect(viewer).not.toBeVisible();
      await expect(thumb).toBeFocused();
      // «Tu participación»: «Fui» en Cena (solo la primera vez, persiste) e identidad en la misma hoja.
      await page.getByRole("button",{name:/^Tu participación · \d de 3 momentos$/}).click();
      const participation=page.getByRole("dialog",{name:"Tu participación",exact:true});
      if(first) {
        await participation.getByRole("radiogroup",{name:"Tu presencia en Cena",exact:true}).getByText("Fui",{exact:true}).click();
        await expect(page.getByRole("button",{name:"Tu participación · 1 de 3 momentos",exact:true})).toBeAttached();
      }
      await expect(participation.getByRole("checkbox",{name:"Mostrar mi participación en el perfil",exact:true})).toBeVisible();
      await participation.press("Escape");await expect(participation).not.toBeVisible();
      await expect(page.getByRole("button",{name:"Tu asistencia a Cena: Fui",exact:true})).toBeVisible();
      first=false;
      // Franja del título: oculta arriba, visible al bajar y devuelve al principio.
      const back=page.getByRole("button",{name:`Volver al principio de ${title}`,exact:true});
      await page.evaluate(()=>window.scrollTo(0,0));
      await expect(back).toBeHidden();
      await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
      await expect(back).toBeVisible();
      await back.click();
      await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
      if(viewport.width>=1024) {
        // La tarjeta fija sigue a la vista, no queda bajo la franja y su menú no se recorta.
        await page.evaluate(()=>window.scrollTo(0,0));
        await page.mouse.wheel(0,1500);
        // El scroll es asíncrono: espera a que se estabilice al final de la página (la fixture
        // solo da ~840 px de recorrido a 900 px de alto) y bien pasado el inicio de la tarjeta.
        let lastY=-1;
        await expect.poll(async()=>{const {y,max}=await page.evaluate(()=>({y:window.scrollY,max:document.documentElement.scrollHeight-window.innerHeight}));const stable=y===lastY&&y>500&&y>=max-1;lastY=y;return stable;},{intervals:[150],timeout:10000}).toBe(true);
        const card=page.getByRole("complementary",{name:"Sobre este recuerdo"});
        await expect(card).toBeInViewport();
        await expect(back).toBeVisible();
        const strip=await back.boundingBox(),box=await card.boundingBox();
        expect(box!.y,"la tarjeta queda bajo la franja «Volver al principio»").toBeGreaterThanOrEqual(strip!.y+strip!.height-1);
        const stickyTop=await card.evaluate(el=>parseFloat(getComputedStyle(el).top));
        expect(Number.isFinite(stickyTop),"la tarjeta tiene un top fijo (sticky)").toBe(true);
        expect(Math.abs(box!.y-stickyTop),"la tarjeta está pegada en su posición sticky").toBeLessThanOrEqual(2);
        testInfo.annotations.push({type:`tarjeta ${viewport.width}px`,description:`top ${box!.y}, franja bottom ${strip!.y+strip!.height}`});
        await card.getByRole("button",{name:"Acciones de Lucía",exact:true}).click();
        const menu=page.getByRole("menu");
        await expect(menu).toBeVisible();
        const item=menu.getByRole("menuitem").first();
        const m=await menu.boundingBox(),c=await card.boundingBox();
        expect(m!.y+m!.height).toBeLessThanOrEqual(c!.y+c!.height+1);
        expect(m!.x+m!.width).toBeLessThanOrEqual(c!.x+c!.width+1);
        expect(await item.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),"el menú queda tapado o recortado").toBe(true);
        testInfo.annotations.push({type:`menú ${viewport.width}px`,description:`menú ${JSON.stringify(m)} dentro de tarjeta ${JSON.stringify(c)}`});
        await page.keyboard.press("Escape");await expect(menu).toBeHidden();
        // La hoja «Añadir acompañante» es un dialog modal: debe verse entera.
        await card.getByRole("button",{name:"Añadir acompañante",exact:true}).click();
        const sheet=page.getByRole("dialog",{name:"Añadir acompañante",exact:true});
        await expect(sheet).toBeVisible();
        const sb=await sheet.boundingBox();
        expect(sb!.y).toBeGreaterThanOrEqual(0);expect(sb!.y+sb!.height).toBeLessThanOrEqual(viewport.height+1);
        await sheet.press("Escape");await expect(sheet).not.toBeVisible();
        await page.evaluate(()=>window.scrollTo(0,0));
      }
      page.off("request",onRequest);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      const shot=testInfo.outputPath(`detalle-${viewport.width}.png`);await page.screenshot({path:shot,fullPage:true});await testInfo.attach(`Detalle ${viewport.width}px`,{path:shot,contentType:"image/png"});
    }
  } finally {await clearExperienceFixtures(owner.id);await deleteExperienceActor(owner);}
});
