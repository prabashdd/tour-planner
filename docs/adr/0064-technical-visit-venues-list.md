# ADR 0064: The technical visit list takes the office's shopping list: address, telephone, and 13 more venues

Status: accepted and built (2026-11-30). The product owner supplied the office's shopping list (`docs/sample_documents/Shopping_List_Red_App.docx`: type, place, address and telephone, with blank Amount and Company Seal columns) and asked to update the technical visit list with its new fields and entries.

## Decision

- **Two new fields on a place: the address and the telephone number** (migration 0050), both optional, with more than one number allowed (written with a slash). The Technical visits page shows and edits them, and the Technical visits card on a booking shows them beside each place, so Transport has the venue's address and number to hand.
- **The list is updated from the document.** Eight entries already on the list were matched and updated with the document's name, address and telephone: Susantha Spice and Herbal Garden, Kosgoda Spice Garden 777 (was "777 Spice"), Upali Premadasa Gems & Jewellery, Aida Gems & Jewellery (was "Ida Gems"), Pure Gems (was "Kandy Pure Gem"), Oak-Ray Wood Carving, Damro Labookelle Tea Factory, Giragama Tea Factory. The product owner confirmed that 777 Spice and Kosgoda Spice Garden are the same venue; Sirilak Spice and Regent Spice, and Lak Arcade and Laksala, were not confirmed as the same, so each pair stays as two entries.
- **Thirteen venues were added:** Regent Spice, Hemachandras (Kandy) Limited, Serene Gem Gallery, Laksala, Nishantha Wood Carving, Lak Medura, Laksaru Wood Carving, Pilimathalawa Tea Factory, Tea Gate, Bluefield Tea Garden, Aloy Silk, Oak-Ray Silk and ODEL PLC. The list now has 25 places. Venues on the old list that the document does not mention (Kingswood Tea Factory, Sirilak Spice, Lak Arcade, Oak-Ray Moonstone) are kept without an address.
- **When each new venue fits was worked out from its town**, by the rule the existing entries follow, since the document does not say: Kandy venues on the drive between Colombo and Kandy; Colombo venues while the group is in Colombo; the Pilimathalawa tea factory between Colombo and Kandy; Bluefield (Ramboda) between Nuwara Eliya and Kandy; Regent Spice (Matale) between Dambulla and Kandy. These can be changed on the page.
- **The Amount and Company Seal columns of the paper list are not carried over:** a technical visit has no cost (ADR 0062).

## Trade-offs

- The route rules of the new venues are inferred, not stated by the product owner; a wrong one only changes which days a place is offered to Transport.
- Where the document gives only a town (Upali Premadasa, ODEL's missing number, Regent Spice's missing address) the address or number is as short as the document, and can be completed on the page.
- "Kosgoda Spice Garden 777" and the address "607 Hegalla, Kosgoda" are the document's two lines read together; the "777" may belong to the address.
- A database without the destinations loaded gets none of the new venues (they need their destinations); add them on the page.
