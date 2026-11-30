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

    let first=true;
    for(const viewport of [{width:390,height:844},{width:1280,height:900}]) {
      await page.setViewportSize(viewport);await page.reload();
      await expect(page.getByRole("heading",{level:1,name:title})).toBeVisible();
      await expect(page.locator('article[id^="moment-"]')).toHaveCount(3);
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
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      const shot=testInfo.outputPath(`detalle-${viewport.width}.png`);await page.screenshot({path:shot,fullPage:true});await testInfo.attach(`Detalle ${viewport.width}px`,{path:shot,contentType:"image/png"});
    }
  } finally {await clearExperienceFixtures(owner.id);await deleteExperienceActor(owner);}
});
